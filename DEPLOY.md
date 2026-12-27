# Deploy — arps-decline-curve-dca

Status at handoff (27 Dec 2026): **code-complete, type-checked and production-built locally**
(`npm run build` ✓; fit engine node-tested against sample CSV — hyperbolic recovers
qᵢ≈2,870 bbl/d, Dᵢ≈0.029/mo, b≈0.69, R²≈0.995 vs synthetic truth 2,850 / 0.028 / 0.65).
NOT yet pushed to GitHub or deployed to Vercel — the workspace had no GitHub credentials and the
connected Vercel token lacks project-write scope (`Access denied`, 27 Dec 2026). Finish with:

## 1. GitHub
```bash
# create empty repo github.com/onwefrancis/arps-decline-curve-dca first, then:
git remote add origin https://github.com/onwefrancis/arps-decline-curve-dca.git
git push -u origin main
```
Then pin it on the profile and set topics from README.

## 2. Vercel (either path)
- **Dashboard:** Add New → Project → Import the GitHub repo. Framework: Vite · Build: `npm run build` · Output: `dist`. Deploy.
- **CLI:** `npx vercel --prod` in this folder.
- **Token fix (for connector deploys):** re-authorise the Arena Vercel connection with project
  create/deploy permissions for team `team_4zX9mpKy3Ry1omlUwB3AdjIe` (user `onwefrancis`), then re-ask the agent to deploy.

## 3. Supabase (optional persistence — demo project only)
1. Create/select a *demo* Supabase project (never the live NCI RIMS database).
2. SQL editor → run `supabase/schema.sql`.
3. Vercel → Settings → Environment Variables (Production): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Redeploy.
Sample data for testing after deploy: `public/sample-niger-delta-production.csv` (synthetic).
