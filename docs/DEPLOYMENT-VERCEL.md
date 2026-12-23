# Deploying to Vercel

The survey is a static Vite SPA. Vercel builds it from `main` and serves `dist/`.
The backend stays on Supabase (`vlhhkrzvygabrcyuhoxd`); nothing runs as a Vercel Function.

## 1. Project settings

`vercel.json` pins the build, so the dashboard defaults can stay as detected:

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Install command | `npm ci` (lockfile-exact; avoids the npm `overrides` non-determinism) |
| Build command | `npm run build` (runs `prebuild`: manifest + service-worker cache version) |
| Output directory | `dist` |
| Node.js version | 22.x (Project → Settings → Build and Deployment) |
| Protected source maps | On (Project → Settings → Deployment Protection), since `vite.config.ts` emits source maps |

The repo has both `package-lock.json` and `yarn.lock`; the explicit `npm ci` stops Vercel from picking yarn.

## 2. Environment variables (Vercel)

Set for **Production** and **Preview**. See `.env.example` for the full list.

| Key | Required | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | `https://vlhhkrzvygabrcyuhoxd.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | yes | anon / publishable key (public by design; RLS protects data) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | same value; read by `src/lib/supabase/client.ts` |
| `VITE_CANONICAL_DOMAIN` | yes | production origin, no trailing slash; fills `<link rel="canonical">` and `og:url` |
| `CANONICAL_DOMAIN` | yes | same value; used by `scripts/generate-manifest.mjs` |
| `VITE_SENTRY_DSN` | no | enables Sentry in production builds |

If `VITE_CANONICAL_DOMAIN` is missing, Vite leaves the literal `%VITE_CANONICAL_DOMAIN%` in `index.html`.

## 3. Supabase CORS (required, or submissions fail)

Every Edge Function only answers origins in its `ALLOWED_ORIGINS` list. They now also read the
`EXTRA_ALLOWED_ORIGINS` secret (comma-separated). In Supabase → Edge Functions → Secrets:

```
EXTRA_ALLOWED_ORIGINS=https://bird-validation-survey.vercel.app
```

Add any custom domain here too. Then redeploy all five functions (`survey-submit`,
`survey-analytics`, `email-notifications`, `ai-strategy-assistant`, `strategic-planner-sync`)
so they pick up the code change. Preview URLs (`*-git-*.vercel.app`) are deliberately **not**
allowed; add one explicitly if you need to test a submission on a preview.

## 4. What `vercel.json` does

- **Routing:** extensionless paths fall back to `index.html` (React Router). Paths with a file
  extension and anything under `/assets/` are never rewritten, so a missing hashed bundle returns
  404 instead of HTML (which the service worker would otherwise cache as JS).
- **Legacy URLs:** `/survey-dashboard(.html)` → the published results on the BIRD site, `/validation-survey.html` →
  `/validation-survey`, `/survey-orientation(.html)` → `/` (308). Static pages `/user-manual`,
  `/resources`, `/privacy-policy`, `/cookie-policy` map to their `.html` files.
- **Caching:** `/assets/*` immutable for 1 year; `service-worker.js` always revalidated;
  `manifest.json` 1 hour.
- **Security headers:** HSTS, `nosniff`, `X-Frame-Options: DENY`, strict referrer,
  Permissions-Policy, COOP.
- **CSP:** shipped as `Content-Security-Policy-Report-Only`. Check the browser console for
  violations across the survey, dashboard, AI assistant and static pages, then rename the header to
  `Content-Security-Policy` to enforce it.

## 5. Verify after deploy

```bash
curl -sI https://<domain>/ | grep -iE 'strict-transport|x-frame|content-security'
curl -sI https://<domain>/assets/does-not-exist.js   # expect 404
curl -sI https://<domain>/survey-dashboard           # expect 307 → bird2026-2035.mtit-barmm.com/survey-dashboard
```

Then submit one test response and confirm it lands in Supabase (no CORS error in the console).
