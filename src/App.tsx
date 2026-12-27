import { useMemo, useState } from 'react';
import {
  fitModel, forecast, parseProductionCSV, sampleSeries, arpsRate, applyScenario,
  DAYS_PER_MONTH, type ProductionSeries, type FitResult,
} from './lib/arps';
import { supabase, persistenceMode } from './lib/supabase';

const MODELS = ['exponential', 'hyperbolic', 'harmonic'] as const;
const fmt = (v: number, d = 0) => v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const STORAGE_KEY = 'dca-scenarios-v1';

interface SavedScenario { id: string; name: string; model: string; qi: number; di: number; b: number; r2: number; eurRemaining: number; lifeMonths: number; createdAt: string; }

function loadLocal(): SavedScenario[] { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'); } catch { return []; } }

function LineChart({ series, labels, yLabel, height = 260 }: {
  series: { name: string; color: string; x: number[]; y: number[]; dash?: boolean }[];
  labels: string[]; yLabel: string; height?: number;
}) {
  const W = 720, H = height, padL = 64, padR = 14, padT = 14, padB = 30;
  const allY = series.flatMap((s) => s.y); const allX = series.flatMap((s) => s.x);
  const yMax = Math.max(...allY) * 1.08 || 1; const xMax = Math.max(...allX) || 1;
  const X = (x: number) => padL + (x / xMax) * (W - padL - padR);
  const Y = (y: number) => H - padB - (y / yMax) * (H - padT - padB);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={yLabel}>
      {ticks.map((t) => (
        <g key={t}><line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke="#e3eaf4" />
          <text x={padL - 8} y={Y(t) + 4} textAnchor="end" fontSize="11" fill="#5b6b82">{fmt(t)}</text></g>
      ))}
      {series.map((s) => (
        <polyline key={s.name} fill="none" stroke={s.color} strokeWidth="2.2" strokeDasharray={s.dash ? '6 4' : undefined}
          points={s.x.map((x, i) => `${X(x)},${Y(s.y[i])}`).join(' ')} />
      ))}
      <text x={padL} y={H - 8} fontSize="11" fill="#5b6b82">{labels[0] ?? ''}</text>
      <text x={W - padR} y={H - 8} textAnchor="end" fontSize="11" fill="#5b6b82">{labels[labels.length - 1] ?? ''}</text>
      <text x={padL} y={12} fontSize="12" fill="#0f2040" fontWeight="700">{yLabel}</text>
    </svg>
  );
}

export default function App() {
  const [data, setData] = useState<ProductionSeries>(() => sampleSeries());
  const [dataName, setDataName] = useState('Synthetic Niger Delta-style sample (built-in)');
  const [qEcon, setQEcon] = useState(25);
  const [scenarioName, setScenarioName] = useState('Sample well — base case');
  const [saved, setSaved] = useState<SavedScenario[]>(loadLocal);
  const [notice, setNotice] = useState('');

  const fits = useMemo<FitResult[]>(() =>
    (MODELS).map((m) => fitModel(data.tMonths, data.oilRate, m)).sort((a, b) => b.r2 - a.r2), [data]);
  const best = fits[0];
  const scenarios = useMemo(() => [
    { name: 'Conservative', qiMult: 0.95, diMult: 1.25 },
    { name: 'Base', qiMult: 1.0, diMult: 1.0 },
    { name: 'Optimistic', qiMult: 1.05, diMult: 0.75 },
  ].map((s) => { const f = applyScenario(best, s.qiMult, s.diMult); return { ...s, fit: f, fc: forecast(f, data.tMonths[data.tMonths.length - 1], qEcon) }; }),
    [best, data, qEcon]);
  const baseFc = scenarios[1].fc;
  const histCum = data.oilRate.reduce((a, q) => a + q * DAYS_PER_MONTH, 0);
  const eur = histCum + baseFc.eurRemainingBbl;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseProductionCSV(text);
      setData(parsed); setDataName(file.name); setScenarioName(file.name.replace(/\.csv$/i, '').replace(/[_-]/g, ' '));
      setNotice(`Loaded ${parsed.oilRate.length} monthly points from ${file.name}.`);
    } catch (err) { setNotice(`CSV error: ${(err as Error).message}`); }
  }

  async function saveScenario() {
    const entry: SavedScenario = {
      id: crypto.randomUUID(), name: scenarioName || 'Untitled forecast', model: best.model,
      qi: best.qi, di: best.di, b: best.b, r2: best.r2, eurRemaining: baseFc.eurRemainingBbl,
      lifeMonths: baseFc.lifeMonths, createdAt: new Date().toISOString(),
    };
    if (supabase) {
      const { error } = await supabase.from('decline_forecasts').insert({
        scenario_name: entry.name, model: entry.model, qi_bbl_d: entry.qi, di_per_month: entry.di, b_factor: entry.b,
        r_squared: entry.r2, q_econ_bbl_d: qEcon, eur_remaining_bbl: entry.eurRemaining, eur_total_bbl: eur, source_label: dataName,
      });
      setNotice(error ? `Supabase save failed (${error.message}). Saved to browser storage instead.` : 'Saved to Supabase (decline_forecasts).');
      if (error) { const n = [entry, ...saved]; setSaved(n); localStorage.setItem(STORAGE_KEY, JSON.stringify(n)); }
    } else {
      const n = [entry, ...saved]; setSaved(n); localStorage.setItem(STORAGE_KEY, JSON.stringify(n));
      setNotice('Saved to browser local storage (demo mode — Supabase env vars not set).');
    }
  }

  const fcX = baseFc.months.length ? [data.tMonths[data.tMonths.length - 1], ...baseFc.months] : [data.tMonths[data.tMonths.length - 1]];
  const fcY = baseFc.months.length ? [arpsRate(best.qi, best.di, best.b, fcX[0]), ...baseFc.rates] : [best.qi];

  return (
    <div className="wrap">
      <header>
        <p className="eyebrow">Digital Oilfield · Production / Reservoir Engineering</p>
        <h1>Automated Arps Decline Curve Analysis (DCA)</h1>
        <p className="sub">Onwe Francis Chiemerie, B.Eng. (GMNSE, P-COREN). Fits exponential, hyperbolic and harmonic Arps models,
          forecasts to an economic limit, and estimates EUR — for production forecasting and reserves workflows.</p>
        <p className="badge">{persistenceMode}</p>
      </header>
      {notice && <p className="notice">{notice}</p>}

      <section className="card">
        <h2>1 · Production history</h2>
        <p className="hint">Currently loaded: <strong>{dataName}</strong> — {data.oilRate.length} monthly points. Upload a CSV with columns like
          <code> date, oil_rate_bbl_d[, gas_rate_scf_d]</code> (oil column is auto-detected). Built-in data is a <em>synthetic</em> Niger Delta-style sample, not real field production.</p>
        <input type="file" accept=".csv,text/csv" onChange={onFile} />
        <button onClick={() => { setData(sampleSeries()); setDataName('Synthetic Niger Delta-style sample (built-in)'); }} style={{ marginLeft: 8 }}>Reload built-in sample</button>
        <label className="field inline"><span>Economic limit q<sub>econ</sub> (bbl/d)</span>
          <input type="number" min={0} step={5} value={qEcon} onChange={(e) => setQEcon(Math.max(0, parseFloat(e.target.value) || 0))} /></label>
      </section>

      <section className="card">
        <h2>2 · Model fits (Nelder–Mead least squares on rate)</h2>
        <table><thead><tr><th>Model</th><th>q<sub>i</sub> (bbl/d)</th><th>D<sub>i</sub> (/mo)</th><th>b</th><th>R²</th><th>RMSE (bbl/d)</th></tr></thead>
          <tbody>{fits.map((f) => (
            <tr key={f.model} className={f.model === best.model ? 'best' : ''}>
              <td style={{ textTransform: 'capitalize' }}>{f.model}{f.model === best.model ? ' ★ best fit' : ''}</td>
              <td>{fmt(f.qi)}</td><td>{f.di.toFixed(4)}</td><td>{f.b.toFixed(3)}</td><td>{f.r2.toFixed(4)}</td><td>{fmt(f.rmse, 1)}</td>
            </tr>))}</tbody></table>
        <p className="hint">Models: exponential q=q<sub>i</sub>e<sup>−D<sub>i</sub>t</sup> · hyperbolic q=q<sub>i</sub>/(1+bD<sub>i</sub>t)<sup>1/b</sup> · harmonic (b=1).
          Best fit by R² is used for the forecast; review all three before any reserves booking.</p>
        <LineChart yLabel="Oil rate (bbl/d) — history vs fits" labels={data.labels}
          series={[
            { name: 'history', color: '#2565c8', x: data.tMonths, y: data.oilRate },
            ...fits.map((f, i) => ({ name: f.model, color: ['#e07a2f', '#1c9a6c', '#8b5fd6'][i], x: data.tMonths, y: f.fitted })),
          ]} />
      </section>

      <section className="card">
        <h2>3 · Forecast &amp; EUR (best-fit model, to q<sub>econ</sub> = {fmt(qEcon)} bbl/d)</h2>
        <div className="kpis">
          <div><span>Historical cumulative</span><strong>{fmt(histCum)} bbl</strong></div>
          <div><span>Remaining forecast (Base)</span><strong>{fmt(baseFc.eurRemainingBbl)} bbl</strong></div>
          <div><span>EUR (Base)</span><strong>{fmt(eur)} bbl</strong></div>
          <div><span>Remaining life (Base)</span><strong>{baseFc.lifeMonths} months ({(baseFc.lifeMonths / 12).toFixed(1)} yr)</strong></div>
        </div>
        {baseFc.truncated && <p className="notice">Forecast truncated at the 600-month (50-year) cap before breaching q<sub>econ</sub> — typical of a long hyperbolic tail (b&lt;1). Remaining volume/EUR are therefore to the cap; extend the horizon in <code>forecast()</code> or apply a terminal decline before booking reserves.</p>}
        <LineChart yLabel="Oil rate (bbl/d) — history + Base forecast" labels={data.labels}
          series={[
            { name: 'history', color: '#2565c8', x: data.tMonths, y: data.oilRate },
            { name: 'forecast', color: '#e07a2f', x: fcX, y: fcY, dash: true },
          ]} />
        <LineChart yLabel="Cumulative production (bbl) — history + Base forecast" labels={data.labels} height={220}
          series={[
            { name: 'hist cum', color: '#2565c8', x: data.tMonths, y: data.tMonths.map((_, i) => data.oilRate.slice(0, i + 1).reduce((a, q) => a + q * DAYS_PER_MONTH, 0)) },
            { name: 'fc cum', color: '#e07a2f', dash: true, x: fcX, y: fcX.map((_, i) => histCum + (baseFc.cumulative[i - 1] ?? 0)) },
          ]} />
      </section>

      <section className="card">
        <h2>4 · Scenario comparison (adjustable multipliers on best fit)</h2>
        <table><thead><tr><th>Scenario</th><th>q<sub>i</sub> ×</th><th>D<sub>i</sub> ×</th><th>Remaining (bbl)</th><th>EUR (bbl)</th><th>Life (months)</th></tr></thead>
          <tbody>{scenarios.map((s) => (
            <tr key={s.name}><td>{s.name}</td><td>{s.qiMult}</td><td>{s.diMult}</td><td>{fmt(s.fc.eurRemainingBbl)}</td>
              <td>{fmt(histCum + s.fc.eurRemainingBbl)}</td><td>{s.fc.lifeMonths}</td></tr>))}</tbody></table>
        <p className="hint">Defaults: Conservative q<sub>i</sub>×0.95, D<sub>i</sub>×1.25 · Base ×1.00 · Optimistic q<sub>i</sub>×1.05, D<sub>i</sub>×0.75.
          Editing these multipliers in code (`src/App.tsx`) is the intended reserves-sensitivity workflow — assumptions are explicit, never hidden.</p>
      </section>

      <section className="card">
        <h2>5 · Save forecast scenario</h2>
        <label className="field"><span>Scenario name</span><input value={scenarioName} onChange={(e) => setScenarioName(e.target.value)} /></label>
        <button className="primary" onClick={saveScenario}>Save scenario</button>
        {saved.length === 0 ? <p className="hint">No saved scenarios yet in this browser.</p> : (
          <table><thead><tr><th>Name</th><th>Model</th><th>R²</th><th>Remaining (bbl)</th><th>Life</th></tr></thead>
            <tbody>{saved.map((s) => (<tr key={s.id}><td>{s.name}</td><td>{s.model}</td><td>{s.r2.toFixed(3)}</td><td>{fmt(s.eurRemaining)}</td><td>{s.lifeMonths} mo</td></tr>))}</tbody></table>)}
      </section>
      <footer>Built by Onwe Francis Chiemerie, B.Eng. (GMNSE, P-COREN) · Decline-curve screening/forecasting aid — verify against material balance, diagnostics and company reserves standards before booking reserves.</footer>
    </div>
  );
}
