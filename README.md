# Automated Arps Decline Curve Analysis (DCA) Tool

Production-ready web tool that automates production forecasting and reserve estimation from historical
well production data — exponential, hyperbolic and harmonic Arps decline — for Production / Reservoir
Engineering workflows.

**Author:** Onwe Francis Chiemerie, B.Eng. (GMNSE, P-COREN) · Lagos, Nigeria
**Petroleum Engineering Portfolio:** [onwe-petroleum-engineering.pages.dev](https://onwe-petroleum-engineering.pages.dev/)
**Stack:** React + TypeScript + Vite, optional Supabase persistence · Deploy target: Vercel

> COREN naming: the author is credited without any "Engr." prefix, per COREN naming compliance.

## What it does
- **Inputs:** CSV upload (columns auto-detected, e.g. `date, oil_rate_bbl_d[, gas_rate_scf_d]`) plus a
  built-in **synthetic** Niger Delta-style sample (60 months; hyperbolic truth qᵢ=2,850 bbl/d, Dᵢ=0.028/mo, b=0.65
  + deterministic variation — sample data for demonstration, *not* a real field's production) and a
  user-configurable economic limit q_econ.
- **Automated fitting:** Nelder–Mead least-squares fit (implemented in `src/lib/arps.ts`, no heavy deps) of
  exponential (b=0), hyperbolic (0&lt;b≤2) and harmonic (b=1) models; reports qᵢ, Dᵢ, b, R² and RMSE for each.
- **Forecasting:** interactive rate–time and cumulative-production charts, remaining producing life to
  q_econ, remaining recoverable volume and **EUR** (historical cumulative + forecast, q × 30.4375 d/mo).
- **Scenarios:** Conservative / Base / Optimistic (explicit qᵢ/Dᵢ multipliers, editable in `src/App.tsx`).
- **Persistence:** Supabase `decline_forecasts` when env vars are set (run `supabase/schema.sql` first);
  otherwise browser local-storage demo mode.

## Engineering disclaimer
Decline-curve screening/forecasting aid only. Always verify with rate/pressure diagnostics, material
balance, offset-well evidence and your company's reserves standards before booking reserves. EUR is
sensitive to q_econ, forecast horizon and the selected (best-R²) model — the app shows all three fits
precisely so the choice stays auditable.

## Run locally
```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # type-check + production build → dist/
```

## Supabase (optional persistence)
1. Create / choose a Supabase project (demo project — not a production app database).
2. Run `supabase/schema.sql` in the SQL editor.
3. Copy `.env.example` → `.env.local`, fill in project URL + anon key, restart.

## Deploy (Vercel)
- **Git path (recommended):** push to GitHub → import in Vercel (framework Vite, build `npm run build`, output `dist`).
- **CLI path:** `npx vercel --prod` from this folder.
- Add Supabase env vars in Vercel → Settings → Environment Variables if persistence is wanted.

## Repository topics (suggested)
`decline-curve-analysis` `arps` `reservoir-engineering` `production-engineering` `eur` `petroleum-engineering` `typescript`
