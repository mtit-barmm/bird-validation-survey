# BIRD 2026–2035 Validation Survey

<div align="center">

**Official 16-Section Stakeholder Validation Instrument for the Bangsamoro Investment Roadmap Development (BIRD) 2026–2035**

[![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.x-06B6D4?logo=tailwindcss)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3ECF8E?logo=supabase)](https://supabase.com/)
[![License](https://img.shields.io/badge/License-MIT-022c22)](LICENSE)

<p align="center">
  <img src="https://img.shields.io/badge/Sections-16-C9A84C" alt="16 Sections">
  <img src="https://img.shields.io/badge/Fields-260%2B-1B4D3E" alt="260+ Fields">
  <img src="https://img.shields.io/badge/Privacy-DPA%202012-065f46" alt="DPA 2012">
</p>

</div>

---

## Overview

This repository contains the **standalone BIRD Validation Survey** — separated from the main [BIRD 2026–2035 platform](https://github.com/mtit-barmm/bird-2035) so it can be deployed, iterated, and analyzed independently.

The survey validates the Bangsamoro Economic and Investment Ecosystem (BEIE) Framework with stakeholders across government, private sector, academe, civil society, and development partners. Responses feed the MEL Dashboard and the investment planning pipeline on the main platform.

Live at **[bird-validation-survey.mtit-barmm.com](https://bird-validation-survey.mtit-barmm.com)**.

### The BIRD Assistant

The button at the bottom right, and **Ask the BIRD Assistant** in the help panel, open the same assistant as the main platform. It greets the respondent, offers questions to press, and explains the survey and BIRD in plain words.

- It answers first from local BIRD data (`src/data/bird/corpus.json`), inside the browser.
- Only a question that the local data cannot answer goes to the `ai-strategy-assistant` Edge Function. The window says so, and labels that answer.
- It explains terms. It does not suggest how to answer the survey.

The assistant is maintained in [bird-2035](https://github.com/mtit-barmm/bird-2035/blob/main/DEVELOPER_DOCs.md#7-the-bird-assistant) and copied here. Change it there first, then copy `src/bird-assistant.ts`, `src/lib/localKnowledgeEngine.ts`, `src/lib/dataGuide.ts`, `src/lib/kpiPlaces.ts`, `src/lib/birdKpis.ts`, `src/lib/birdCorpus.ts`, `src/lib/formulas.ts`, `src/data/bird/corpus.json`, `ChatText.tsx`, `FloatingAIAssistant.tsx` and the Edge Function. The chat window of the static pages is `public/assistant-chat.js`, a copy of `public/assets/assistant-chat.js` there.

### The 16 Sections

| Step | Section | Focus |
|------|---------|-------|
| 0 | Welcome & Orientation | Readiness, ecosystem understanding |
| 1 | Privacy & Consent | DPA 2012 consent (only required field) |
| 2 | Respondent Profile | Stakeholder category, province, expertise |
| 3 | BEIE & Systems Thinking | Framework legitimacy, archetypes |
| 4 | Cluster 1: Foundations | Agri-fishery, halal industry priorities |
| 5 | Cluster 2: Transformers | Value-chain upgrading, HEDS |
| 6 | Cluster 3: Enablers | Infrastructure, connectivity, education |
| 7 | Cluster 4: Connectors | BIMP-EAGA, trade, logistics |
| 8 | Cluster 5: Financiers | Islamic finance, inclusion |
| 9 | Operating Systems | Governance & delivery mechanisms |
| 10 | IEDS & 3-Phase Plan | Sequencing priorities |
| 11 | Metrics & KPIs | KPI importance ratings |
| 12 | Balanced Scorecard | Four-perspective alignment |
| 13 | Priority Actions & Budget | 10 actions, ₱ budget realism |
| 14 | Resources & Engagement | Participation preferences |
| 15 | Review & Submission | Accuracy confirmation, final consent |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 · TypeScript · Vite 6 · Tailwind CSS 3 |
| Validation | Zod (pilot mode: all fields optional except consent) |
| Backend | Supabase (Auth + Postgres + Edge Functions) |
| Deployment | Vercel (static build, `dist/`) |
| Assistant | Local knowledge engine, with an online function as support |
| Analytics | Google Tag Manager `GTM-N4JV36H6` |
| Toasts | sonner |
| Monitoring | Sentry (optional, via `VITE_SENTRY_DSN`) |

---

## Project Structure

```
bird-validation-survey/
├── index.html                        # App entry (survey-branded meta/OG/JSON-LD)
├── package.json
├── vite.config.ts
├── vercel.json                       # Static deploy config + CSP headers
├── tailwind.config.ts
├── public/
│   ├── manifest.json                 # PWA manifest (survey branding)
│   ├── user-manual.html              # Guide to the survey and the platform
│   ├── resources.html                # Documents & references hub
│   ├── privacy-policy.html           # DPA 2012 privacy notice
│   └── cookie-policy.html
├── src/
│   ├── main.tsx                      # Entry (optional Sentry init)
│   ├── bird-assistant.ts             # BIRD Assistant for the static pages → /bird-assistant.js
│   ├── App.tsx                       # Routes: / orientation, /validation-survey, /dashboard
│   ├── index.css
│   ├── components/
│   │   ├── AppLayout.tsx             # Survey shell (header/wizard/footer)
│   │   ├── theme-provider.tsx
│   │   ├── auth/                     # AuthModal, UserProfileModal (optional sign-in)
│   │   ├── branding/                 # StratLogo, PlatformBadge
│   │   └── strategic/
│   │       ├── FloatingAIAssistant.tsx  # BIRD Assistant chat window
│   │       ├── SurveyWizard.tsx      # 16-step wizard orchestrator
│   │       └── Section0…15_*.tsx     # One component per survey section
│   ├── contexts/AppContext.tsx
│   ├── hooks/useAuth.ts              # Supabase auth (anonymous-friendly)
│   └── lib/
│       ├── api.ts                    # Submission client
│       ├── survey-schema.ts          # Zod schema — 260+ optional fields
│       ├── localKnowledgeEngine.ts   # BIRD Assistant: rules and exact answers
│       ├── dataGuide.ts              # BIRD Assistant: what the data means and where it is
│       ├── kpiPlaces.ts              # BIRD Assistant: any KPI for any place
│       ├── birdKpis.ts               # BIRD Assistant: KPI names and number formats
│       ├── birdCorpus.ts             # BIRD Assistant: search over corpus.json
│       ├── formulas.ts               # BIRD scoring (RI / Risk / VI)
│       ├── supabase.ts               # Client + edge function endpoints
│       └── utils.ts
└── supabase/
    ├── functions/
    │   ├── survey-submit/            # Stores submissions (service role)
    │   ├── survey-analytics/         # Figures for the live dashboard
    │   ├── ai-strategy-assistant/    # Online half of the BIRD Assistant
    │   ├── strategic-planner-sync/   # Shared with bird-2035
    │   └── email-notifications/      # Welcome/notification emails
    └── migrations/
```

---

## Data Flow

```
SurveyWizard (React)
      │  Partial<SurveySchemaType> (all 16 sections)
      ▼
src/lib/api.ts          (the draft stays in localStorage until it is sent)
      │
      ▼ POST (Bearer token optional)
survey-submit Edge Function
      │  validates consent, links auth user when present
      ▼
survey_responses table (RLS)
      │
      ▼ PII-stripped view (survey_response_stats)
/dashboard (live analytics, anon-safe)
```

- **Consent is the only required field** (pilot mode). All other fields are optional.
- **PII** (name/email) is stored only when explicitly provided (opt-in, DPA 2012).
- The public dashboard reads only the **PII-stripped view** — never the base table.

---

## Getting Started

```bash
# 1. Install
npm install

# 2. Run dev server (http://localhost:3000)
npm run dev

# 3. Production build
npm run build

# 4. Checks
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm run preview     # serve the production build
```

### Environment Variables

| Variable | Purpose |
|----------|---------|
| `VITE_SUPABASE_URL` | Supabase project URL (required) |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon or publishable key (required) |
| `VITE_SENTRY_DSN` | Enable Sentry monitoring when set |

### Backend

Merging a change to `supabase/functions/`, or a new timestamped migration, into `main` deploys it through `.github/workflows/upload-release-asset.yml`. That needs the GitHub secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`. The online half of the assistant also needs `ANTHROPIC_API_KEY` in Supabase. Do not use `supabase db push`: both apps share one project, and its history differs from the older files.

---

## Deployment (Vercel)

`vercel.json` is preconfigured: `npm install` → `npm run build` → serves `dist/`, with SPA rewrites and security headers. The pages in `public/` deploy with the app. See [docs/DEPLOYMENT-VERCEL.md](docs/DEPLOYMENT-VERCEL.md).

---

## Related

- **Main platform**: [BIRD-2026-2035](https://github.com/mtit-barmm/bird-2035) — Strat Planner Pro engine, MEL Dashboard, BIRD Assistant
- **Survey guide**: [SURVEY_GUIDE.md](SURVEY_GUIDE.md) — question architecture & methodology
- **Developer documentation**: [DEVELOPER_DOCs.md](https://github.com/mtit-barmm/bird-2035/blob/main/DEVELOPER_DOCs.md) — architecture of both apps
- **User manual**: [USER_MANUAL.md](USER_MANUAL.md) — respondent & administrator guide

## License

MIT © BOI-MTIT, BARMM · Developed by [ASilva Innovations](https://asilvainnovations.com)
