export type ModelName = 'exponential' | 'hyperbolic' | 'harmonic';
export interface FitResult { model: ModelName; qi: number; di: number; b: number; r2: number; rmse: number; fitted: number[]; }
export interface ProductionSeries { tMonths: number[]; oilRate: number[]; gasRate: number[]; labels: string[]; }

export const DAYS_PER_MONTH = 30.4375; // 365.25 / 12

/** Arps rate equation. t in months, qi in bbl/d (oil), Di in 1/month, b = decline exponent. */
export function arpsRate(qi: number, di: number, b: number, t: number): number {
  if (t <= 0 || qi <= 0) return qi;
  if (b === 0 || di <= 0) return qi * Math.exp(-di * t);
  return qi / Math.pow(1 + b * di * t, 1 / b);
}

function sse(params: number[], model: ModelName, t: number[], q: number[]): number {
  const [qi, di] = params; const b = model === 'exponential' ? 0 : model === 'harmonic' ? 1 : params[2];
  if (qi <= 0 || di <= 0 || di > 2 || (model === 'hyperbolic' && (b < 0 || b > 2))) return 1e18;
  let s = 0;
  for (let i = 0; i < t.length; i++) { const d = arpsRate(qi, di, b, t[i]) - q[i]; s += d * d; }
  return s;
}

/** Small Nelder-Mead optimiser (no external deps) minimising squared rate error. */
function nelderMead(f: (p: number[]) => number, x0: number[], step: number[], iters = 600): number[] {
  const n = x0.length;
  let simplex: number[][] = [x0.slice()];
  for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += step[i]; simplex.push(p); }
  let vals = simplex.map(f);
  const sort = () => { const idx = simplex.map((_, i) => i).sort((a, b) => vals[a] - vals[b]); simplex = idx.map((i) => simplex[i]); vals = idx.map((i) => vals[i]); };
  for (let iter = 0; iter < iters; iter++) {
    sort();
    const centroid = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) centroid[j] += simplex[i][j] / n;
    const worst = simplex[n];
    const refl = centroid.map((c, j) => c + (c - worst[j]));
    const fr = f(refl);
    if (fr < vals[0]) {
      const exp = centroid.map((c, j) => c + 2 * (c - worst[j])); const fe = f(exp);
      if (fe < fr) { simplex[n] = exp; vals[n] = fe; } else { simplex[n] = refl; vals[n] = fr; }
    } else if (fr < vals[n - 1]) { simplex[n] = refl; vals[n] = fr; }
    else {
      const con = centroid.map((c, j) => c + 0.5 * (worst[j] - c)); const fc = f(con);
      if (fc < vals[n]) { simplex[n] = con; vals[n] = fc; }
      else for (let i = 1; i <= n; i++) { simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j])); vals[i] = f(simplex[i]); }
    }
  }
  sort(); return simplex[0];
}

export function fitModel(t: number[], q: number[], model: ModelName): FitResult {
  const qi0 = Math.max(...q.slice(0, 3));
  const tLast = t[t.length - 1] || 1; const qLast = q[q.length - 1] || 1;
  const di0 = Math.min(0.5, Math.max(0.001, -Math.log(Math.max(qLast / qi0, 0.01)) / tLast));
  const x0 = model === 'hyperbolic' ? [qi0, di0, 0.7] : [qi0, di0];
  const step = model === 'hyperbolic' ? [qi0 * 0.1, di0 * 0.3 + 0.005, 0.15] : [qi0 * 0.1, di0 * 0.3 + 0.005];
  const p = nelderMead((pp) => sse(pp, model, t, q), x0, step);
  const qi = p[0]; const di = p[1]; const b = model === 'exponential' ? 0 : model === 'harmonic' ? 1 : Math.min(Math.max(p[2], 0), 2);
  const fitted = t.map((tt) => arpsRate(qi, di, b, tt));
  const mean = q.reduce((a, v) => a + v, 0) / q.length;
  const ssTot = q.reduce((a, v) => a + (v - mean) ** 2, 0);
  const ssRes = q.reduce((a, v, i) => a + (v - fitted[i]) ** 2, 0);
  return { model, qi, di, b, r2: ssTot > 0 ? 1 - ssRes / ssTot : 0, rmse: Math.sqrt(ssRes / q.length), fitted };
}

export interface Forecast { months: number[]; rates: number[]; cumulative: number[]; eurRemainingBbl: number; lifeMonths: number; truncated: boolean; }

/** Monthly forecast from the end of history until q < qEcon or maxMonths cap. Volume uses q(bbl/d) × days/month. */
export function forecast(fit: FitResult, startT: number, qEcon: number, maxMonths = 600): Forecast {
  const months: number[] = []; const rates: number[] = []; const cumulative: number[] = [];
  let cum = 0; let life = 0;
  for (let m = 1; m <= maxMonths; m++) {
    const tq = startT + m; const rate = arpsRate(fit.qi, fit.di, fit.b, tq);
    if (rate < qEcon) break;
    cum += rate * DAYS_PER_MONTH; life = m;
    months.push(tq); rates.push(rate); cumulative.push(cum);
  }
  const truncated = rates.length > 0 && rates[rates.length - 1] >= qEcon; // hit cap before breaching q_econ (long hyperbolic tail)
  return { months, rates, cumulative, eurRemainingBbl: cum, lifeMonths: life, truncated };
}

export function applyScenario(fit: FitResult, qiMult: number, diMult: number): FitResult {
  return { ...fit, qi: fit.qi * qiMult, di: fit.di * diMult, fitted: fit.fitted };
}

/** Flexible CSV parser: finds a date/time column and oil-rate column by header keywords; falls back to first two numeric columns. */
export function parseProductionCSV(text: string): ProductionSeries {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 3) throw new Error('CSV needs a header row plus at least 2 data rows.');
  const split = (l: string) => l.split(/[,\t;]/).map((c) => c.trim());
  const header = split(lines[0]).map((h) => h.toLowerCase());
  const findCol = (keys: string[]) => header.findIndex((h) => keys.some((k) => h.includes(k)));
  let dateCol = findCol(['date', 'month', 'time', 'period']);
  let oilCol = findCol(['oil', 'q_o', 'qo', 'rate']);
  let gasCol = findCol(['gas', 'gor']);
  const rows = lines.slice(1).map(split);
  if (oilCol < 0) oilCol = 1;
  if (dateCol < 0 || dateCol === oilCol) dateCol = 0;
  if (gasCol === oilCol) gasCol = -1;
  const labels: string[] = []; const oilRate: number[] = []; const gasRate: number[] = [];
  for (const r of rows) {
    const qv = parseFloat((r[oilCol] ?? '').replace(/,/g, ''));
    if (!Number.isFinite(qv)) continue;
    labels.push(r[dateCol] ?? String(labels.length));
    oilRate.push(qv);
    const gv = gasCol >= 0 ? parseFloat((r[gasCol] ?? '').replace(/,/g, '')) : NaN;
    gasRate.push(Number.isFinite(gv) ? gv : 0);
  }
  if (oilRate.length < 3) throw new Error('Could not find at least 3 numeric oil-rate rows. Expected columns like: date, oil_rate_bbl_d[, gas_rate].');
  return { tMonths: labels.map((_, i) => i), oilRate, gasRate, labels };
}

/** Synthetic Niger Delta-style monthly history (hyperbolic truth qi=2850, Di=0.028/mo, b=0.65 + small deterministic variation).
 *  Clearly synthetic/sample data for demonstrating the workflow — not a real field's production. */
export function sampleSeries(): ProductionSeries {
  const labels: string[] = []; const oilRate: number[] = []; const gasRate: number[] = [];
  const base = new Date(2024, 0, 1);
  for (let m = 0; m < 60; m++) {
    const q = arpsRate(2850, 0.028, 0.65, m) * (1 + 0.03 * Math.sin(m * 1.7) + 0.015 * Math.cos(m * 0.6));
    oilRate.push(Math.round(q));
    gasRate.push(Math.round(q * (420 + 8 * m)));
    labels.push(base.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' }));
  }
  return { tMonths: labels.map((_, i) => i), oilRate, gasRate, labels };
}
