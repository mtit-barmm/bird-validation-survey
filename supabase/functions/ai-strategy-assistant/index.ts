// ─── BIRD ASSISTANT, ONLINE HALF: ai-strategy-assistant v3.0 (2026-12-23) ─────
//
// The BIRD Assistant answers from the project's own data, in the browser
// (src/lib/localKnowledgeEngine.ts). bird-validation-survey calls this function only
// when that data holds no answer. The bird-2035 platform does not call it at all.
//
// This file is identical in bird-2035 and bird-validation-survey, because both
// repositories deploy to the same Supabase project. Change both copies together.
// It must stay deployed with JWT verification off: survey visitors are not signed in.
//
// Secrets: ANTHROPIC_API_KEY (required), IP_HASH_SALT, EXTRA_ALLOWED_ORIGINS.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ─── CORS ─────────────────────────────────────────────────────────────────────
// SECURITY FIX (re-applied 2026-08-01 — this reverted from an earlier fix
// this session; see conversation history): '*' let any site on the internet
// call this endpoint, which proxies to a paid AI API. Real allowlist instead,
// computed per-request inside the handler below so it can check the actual
// requesting origin.
const ALLOWED_ORIGINS = [
  // The BIRD platform (bird2026-2035.mtit-barmm.com) does NOT call this function: its
  // BIRD Assistant works in the browser. Do not add the platform's origins here.
  'http://localhost:5173', 'http://localhost:8080',
  'https://bird-validation-survey.mtit-barmm.com',
  'https://bird-validation-survey.bolt.host', 'https://mtit-barmm.com',
  // More origins, comma-separated, can be set as the Edge Function secret EXTRA_ALLOWED_ORIGINS.
  ...(Deno.env.get('EXTRA_ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),
];
function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    return new URL(origin).hostname.endsWith('.webcontainer-api.io');
  } catch {
    return false;
  }
}
function buildCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  if (isAllowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin as string;
  return headers;
}

// ─── SUPABASE ────────────────────────────────────────────────────────────────
// The project this function runs on. Supabase provides both values automatically.
const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
);

// ─── Rate limiting ────────────────────────────────────────────────────────────
// Proxies a PAID Anthropic API call on every request and is invoked from
// browser code with the public anon key. Backed by ai_assistant_rate_limit_log
// (migration 20260802000000) because Edge Functions are stateless.
const RATE_LIMIT_MAX_CALLS = 20;
const RATE_LIMIT_WINDOW_MINUTES = 30;
const IP_HASH_SALT = Deno.env.get('IP_HASH_SALT') ?? 'bird-2026-2035-fallback-salt';

async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(`${IP_HASH_SALT}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ─── Anthropic Configuration ──────────────────────────────────────────────────
// Migrated from OpenAI 2026-08-01 (OpenAI account hit insufficient_quota).
// Env var name in Supabase secrets dashboard: ANTHROPIC_API_KEY
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const DEFAULT_MODEL = 'claude-sonnet-5';

// ─── Platform Constants ───────────────────────────────────────────────────────
const PLATFORM_NAME = 'bird-2035';
const PLATFORM_LOGO = 'https://lydsisparsmvextskevw.supabase.co/storage/v1/object/public/bird-images/MTIT%20Logo.png';

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Plans are never looked up here. Callers are not signed in, so a plan id in the
// request must not make the service-role client read someone else's plan.

// jsonResponse/errorResponse are defined inside Deno.serve below, where the
// per-request origin is available for buildCorsHeaders(). They can't live at
// module level any more now that CORS depends on the actual requesting origin.

const sStr = (v: unknown, n = 5000) =>
  typeof v === 'string' ? v.substring(0, n).trim() : '';
const sArr = <T>(a: unknown, n = 50): T[] =>
  Array.isArray(a) ? (a as T[]).slice(0, n) : [];

// ─── BIRD 2026-2035 Expert Context ────────────────────────────────────────────
const BIRD_CONTEXT = `
══════════════════════════════════════════════════════════════════════════════
BIRD 2026-2035 — BANGSAMORO INVESTMENT ROADMAP (OFFICIAL KNOWLEDGE BASE)
Published by: Bureau of Investments – Ministry of Trade, Investments and Tourism
              (BOI-MTIT), Bangsamoro Autonomous Region in Muslim Mindanao (BARMM)
══════════════════════════════════════════════════════════════════════════════

▌REGIONAL PROFILE (Verified Data)
• Population: 4.54M (five provinces, excluding Sulu; PSA)
• GRDP: ₱266.59B (2025, PSA five-province series, constant 2018 prices); growth 5.0% (2025).
  ₱299.5B (2024) described the region before Sulu's exclusion — do not use it as the current baseline
• Sectoral shares: Services 42.0% | AFF 32.4% | Industry 25.6% (MFBM, 2025)
• Poverty incidence (families): 12.8% of families (full-year 2025, PSA), from 26.0% (2023) and 26.1% (2021) on PSA's five-province series (Sulu excluded, Isabela City counted in Region IX); population 18.4% (2025); subsistence 1.8%.
  Roadmap target: below 8% by 2035 (11% or below at the 2028 gate, 10% or below at the 2030 checkpoint).
  Province, families 2025: Basilan (excl. Isabela City) 10.4%, Lanao del Sur 3.2% (CV above 10%), Maguindanao del Norte 19.0%, Maguindanao del Sur 17.8%, Tawi-Tawi 11.6%, Cotabato City 16.7%; SGA not estimated separately.
  23.5% (2023), 28.0% (2021) and 52.9% (2018) included Sulu and are not comparable; 34.8% was first semester 2023. Never describe 2025 against an earlier draft target.
• Investment approvals: ₱5.0B (2025); ₱5.1B in January–April 2026 (BBOI)
• Provinces: Lanao del Sur, Maguindanao del Norte, Maguindanao del Sur, Basilan,
  Tawi-Tawi, plus Cotabato City and the Special Geographic Area (SGA).
  Sulu has been outside BARMM since the Supreme Court decision of 9 September 2024

▌PROVINCIAL ECONOMIC SNAPSHOT
• Maguindanao del Norte: Fastest growing (4.1%, 2024); GDP ₱81.91B; Services 53%
• Lanao del Sur: 4.0% (2024); Agus hydro cascade; DoleFil ₱306M pineapple facility
• Basilan: ASG-free since June 2024 (PIA, 2025) — investment normalization underway
• Tawi-Tawi: 1.1% growth; seaweed, fisheries, BIMP-EAGA proximity advantages
• → Island provinces exhibit "Success to the Successful" archetype vs mainland

▌BEIE FRAMEWORK (Bangsamoro Economic and Investment Ecosystem)
Organizes BARMM into 5 interconnected investment clusters:
1. FOUNDATIONS: Agriculture, Fisheries, Forestry, Energy, Environment
   - Key: ZBIP (₱6.67B), Agus hydro, rubber, coconut, seaweed, aquaculture
   - Problem: AFF contracted 4.2% (2024); post-harvest losses 20-40%
2. TRANSFORMERS: Industry, Manufacturing, Logistics, Halal Processing
   - Key: Bangsamoro Halal Park (Matanog), BHB → OIC/SMIIC accreditation
   - Market: Global halal market = USD 2.3 trillion
3. ENABLERS: Infrastructure, Social Services & Protection, Health
   - Key: BEGMP (1-day digital registration), ZBIP, TESDA alignment
   - Gap: ~39–40% household electrification (EC areas); <30% broadband; functional literacy 64.7%
     (basic literacy 81.0%, lowest of any region; PSA 2024)
4. CONNECTORS: Tourism, Digital Connectivity, Trade, BIMP-EAGA
   - Key: UAE/GCC halal corridor; BIMP-EAGA EGL Sub-Committee Plan 2025-2028
5. FINANCIERS: Islamic Banking, Waqf, Takaful, Microfinance
   - Key: Al-Amanah expansion; RA 11439 (Islamic Banking Law)
   - Gap: Islamic banking assets <₱2B (target ₱20B+ by 2035)
Cross-Cutting OS: Moral Governance, Resilience, Peace & Security, Human Capital,
                  Environmental Stewardship (Khalifa principle)

▌5 STRATEGIC LEVERAGE POINTS (Adapted Meadows 1999)
LP1 — Halal Certification Integrity [Critical]: OIC/SMIIC accreditation, BHB capacity,
      21-day processing target, global halal market access gateway
LP2 — Infrastructure & Human Capital [Critical]: ZBIP, BSEMP, BEGMP, TVET-industry
      alignment, raise B1 Growth-Resource Constraint ceiling
LP3 — Governance & Investor Confidence [High]: BIF-Net activation, moral governance,
      BBOI aftercare, R2 feedback loop (governance→confidence→investment)
LP4 — Islamic Finance Mobilization [High]: Al-Amanah, Takaful, Waqf, Islamic fintech
LP5 — Green Economy Activation [High]: JMC 2026-01 (Carbon Credits + PES),
      Bangsamoro Forestry Code, REDD+ program, eco-tourism fees

▌STRATEGIC OPTIONS (Report Chapter 3, Tables 3-9 and 3-11)
Analytical composite (weights 20/18/16/15/15/10/6): IEDS 8.83 · HEDS 7.53 · IFES 7.46 · GEMS 7.16.
Validation survey (n = 75): IEDS 6.05 · HEDS 5.90 · IFES 5.77 · GEMS 5.73 — same rank order.
Earlier drafts' 8.93 / 8.33 used superseded weights; never quote them as current.
Validation survey: 76 consented responses, 3–20 August 2026 (non-probability sample).

▌BALANCED SCORECARD (Chapter 5; 27 objectives, codes F1–F6, S1–S7, P1–P7, L1–L7)
Weights: Financial 30%, Stakeholder 25%, Internal Process 25%, Learning & Growth 20%.
Baselines and targets are in the KPI list below. That list wins over any other figure.
Family poverty is 12.8% (2025), with planning values of 11% (2028), 10% (2030) and below 8% (2035).
Household electrification reaches 90% by 2035 and 100% by 2040.

▌IMPLEMENTATION PHASES (public catalytic envelope ₱120-160B; total investment needed ₱0.99-1.13T at ICOR 3.5-4.0, about 6-9x the public envelope)
Phase 1 — Foundation Building (2026-2028): ₱35-45B
  • BHB operationalisation (OIC/SMIIC alignment)
  • Bangsamoro Forestry Code enactment + JMC 2026-01 signing
  • 1-day digital business registration (BEGMP)
  • Bangsamoro Halal Park groundbreaking, Matanog
  • ZBIP construction commenced (80% complete by 2028, operating by 2030, fully integrated by 2035); BIF-Net secretariat designated (BOI-MTIT)
Phase 2 — Acceleration (2029-2031): ₱50-65B
  • Halal Park Phase 1 operational; OIC full recognition
  • REDD+ registered; PES payments activated
  • Islamic banking in all five provincial capitals
  • Cold chain/logistics hubs deployed; functional literacy 72% (2030)
Phase 3 — Consolidation & Global Integration (2032-2035): ₱35-50B
  • SMIIC Mutual Recognition Arrangement (MRA) secured
  • ₱500M+ annual green revenue (carbon + PES)
  • Full BIMP-EAGA integration; ZBIP fully operational
  • GRDP ₱550B+; poverty below 8% of families; 90% electrification (100% by 2040)

▌SYSTEMS ARCHETYPES IN BARMM CONTEXT (Chapter 3)
A1. Fixes that Fail: Subsidies suppress market signals; performance-linked replacements needed
A2. Shifting the Burden: Donor dependency undermines autonomous revenue (JMC 2026-01 corrective)
A3. Success to the Successful: Mainland vs island province disparity (affirmative investment policies)
A4. Growth & Underinvestment: Approval surge outpaces energy/skills/digital capacity
A5. Escalation: Rido/clan dynamics vs inter-provincial competition
A6. Big Man: Patronage politics undermines governance (merit-based civil service corrective)
A7. Tragedy of the Commons: Fragmented watershed/fishery governance (Forestry Code corrective)

▌KEY REGULATORY ANCHORS
• Bangsamoro Organic Law (RA 11054, 2018) — autonomous governance foundation
• CREATE MORE Act (RA 12066) — national tax incentive framework
• RA 11439 — Islamic Banking Law (Shariah-compliant finance expansion)
• 2nd Bangsamoro Development Plan (BDP) 2023-2028 — medium-term priorities
• BHIDP 2025-2030 — Halal industry development (MTIT-BARMM)
• BSEMP — Renewable energy targets (75.86% → 85%+ by 2035)
• BEGMP 2025-2030 — e-Governance master plan (MICT)
• BIMP-EAGA EGL Sub-Committee Strategic Plan 2025-2028

RULES: Never invent data. Respect Islamic values (khalifa stewardship, moral governance,
halal integrity). Sulu and Isabela City are outside BARMM. Targets are planning values, not results.
`;

// GENERATED by scripts/kb/build.py: begin
const BIRD_DATA = `
▌BIRD KPIs (Master KPI Registry): ID | measure | baseline | 2028 | 2030 | 2035 target | objective | leverage points
BIRD-001 | GRDP, five provinces (₱B, 2018 prices) | ₱266.59B (2025) | 331 | 383 | ₱550B | F2 Grow Regional Economy | LP2+LP1
BIRD-002 | Investment approvals (₱B/yr) | ₱5B (2025) | 6.5 | 10 | ₱15B | F1 Increase Investment Approvals | LP3+LP1
BIRD-003 | Total export value (₱B/yr) | Below ₱10B (2024) | 20 | 26 | ₱40B | F3 Expand Export Revenue | LP1+LP2
BIRD-004 | Islamic banking assets (₱B) | Below ₱2B (2024) | 8 | 14 | ₱20B | F5 Mobilize Islamic Finance | LP4
BIRD-005 | Green revenue: carbon credits + PES (₱M/yr) | ₱0 (2024) | 66.5 | 100 | ₱500M | F4 Activate Green Economy Revenue | LP5+LP3
BIRD-006 | Poverty incidence among families (% ↓) | 12.8% (2025) | 11 | 10 | Below 8% | S4 Reduce Poverty | LP4+LP3
BIRD-007 | Jobs reported by investment-approved firms (no.) | 2,029 (2025) | 6,809 | 10,008 | 20,000 | S6 Create Quality Employment | LP3+LP1
BIRD-008 | Halal-certified MSMEs (no.) | About 500 (2024) | 1,499 | 3,002 | 5,000 | S3 Empower MSMEs through Certification | LP1
BIRD-009 | Adult financial inclusion (%) | About 38% (2024) | 49.3 | 55 | 70% | S5 Improve Community Access to Finance | LP4
BIRD-010 | Provincial growth disparity (pp ↓) | About 3.9 pp (2024) | 2.5 | 2 | ≤ 1.5 pp | S7 Ensure Provincial Equity | LP2+LP4
BIRD-011 | Budget execution rate (%) | Below 80% (2024) | 85 | 88 | 90% | P4 Accelerate Infrastructure Delivery | LP3
BIRD-012 | Inter-agency coordination score (/10) | About 5.5/10 (2024) | 6.5 | 7.5 | 8/10 | P5 Synchronize BMOA Programs | LP3
BIRD-013 | JMC No. 2026-01 implementation (%) | 0% (2025) | 36 | 60 | 100% | P6 Activate Green Economy Programs | LP5+LP3
BIRD-014 | Climate-risk screening of major projects (%) | 0% (2024) | 60 | 85 | 100% | P7 Ensure Climate Resilience | LP5+LP2
BIRD-015 | Halal certification processing time (days ↓) | Up to 60 days (2024) | 40 | 30 | ≤ 21 days | P3 Strengthen Halal Certification | LP1+LP3
BIRD-016 | Digital procurement and licensing adoption (%) | Below 30% (2024) | 70 | 90 | 100% | P1 Streamline Investment Facilitation | LP3
BIRD-017 | Public financial disclosure compliance (%) | About 65% (2024) | 80 | 95 | 100% | P5 Synchronize BMOA Programs | LP3
BIRD-018 | Functional literacy (ages 10–64) (%) | 64.7% (2024) | 68 | 72 | 75% | L5 Improve Functional Literacy | LP2+LP1
BIRD-019 | Halal certification officers trained (no.) | Below 50 (2024) | 63.4 | 70 | 100 | L1 Build Halal Expertise | LP1
BIRD-020 | Islamic finance professionals (no.) | Below 20 (2024) | 30 | 35 | 50 | L2 Develop Islamic Finance Professionals | LP4
BIRD-021 | IPA staff certified or trained (%) | Below 50% (2024) | 63.3 | 70 | 80% | L3 Strengthen IPA Capacity | LP3
BIRD-022 | BEGMP digital services launched (no.) | Below 5 (2024) | 11.7 | 15 | 20 | L4 Foster Digital Innovation | LP3
BIRD-023 | LGU staff trained on carbon/PES (no.) | 0 (2024) | 80 | 120 | 200 | L6 Develop Green Economy Expertise | LP5
BIRD-024 | TESDA training regulations for priority sectors (no.) | 0 (2024) | 3.3 | 5 | 15 | L7 Align TESDA with Industry | LP1+LP3
BIRD-025 | Broadband connectivity (%) | Below 30% (2024) | 58 | 70 | 85% | L4 Foster Digital Innovation | LP2
BIRD-026 | Household electrification (EC areas) (%) | 39.5% (2023) | 60.6 | 68.9 | 90% | L4 Foster Digital Innovation | LP2
BIRD-027 | Government offices with broadband (%) | Below 40% (2024) | 70 | 90 | 100% | L4 Foster Digital Innovation | LP2+LP3
BIRD-028 | Functional Negosyo Centers (no.) | About 60 (2024) | 80 | 90 | 100 | L3 Strengthen IPA Capacity | LP1+LP3
BIRD-029 | Annual tourist arrivals (M) | Below 0.5M (2024) | 1 | 2 | 3M | L7 Align TESDA with Industry | LP1+LP2
BIRD-030 | Halal export value (₱B) | Below ₱0.5B (2024) | 1.5 | 3 | ₱5B | F3 Expand Export Revenue | LP1+LP2
BIRD-031 | Digitally enabled MSMEs (no.) | Below 1,000 (2024) | 2,500 | 3,500 | 5,000 | L4 Foster Digital Innovation | LP1+LP2
BIRD-032 | Ecozone investment pipeline (₱B) | ₱1.35B (2024) | 1.6 | 1.8 | ₱2B | F1 Increase Investment Approvals | LP1+LP2
BIRD-033 | Industrial locators operational (no.) | About 40 (2024) | 60 | 80 | 100 | L3 Strengthen IPA Capacity | LP1+LP2
BIRD-034 | Digital customs clearance adoption (%) | Below 15% (2024) | 40 | 65 | 85% | P1 Streamline Investment Facilitation | LP2+LP3
BIRD-035 | Certified halal hospitality facilities (no.) | About 20 (2024) | 50.1 | 99.9 | 200 | L1 Build Halal Expertise | LP1
BIRD-036 | Islamic banking branches and outlets (no.) | About 15 (2024) | 40 | 70 | 100 | L2 Develop Islamic Finance Professionals | LP4
BIRD-037 | MSME accounts with Shariah-compliant products (no.) | Below 5,000 (2024) | 19,985 | 35,015 | 50,000 | L2 Develop Islamic Finance Professionals | LP4
BIRD-038 | Waqf-managed community enterprises (no.) | About 12 (2024) | 25 | 40 | 60 | L2 Develop Islamic Finance Professionals | LP4
BIRD-039 | Climate-takaful products deployed (no.) | 0 (2024) | 2 | 5 | 10 | L2 Develop Islamic Finance Professionals | LP5+LP4
BIRD-040 | Farmer and fisher cooperatives strengthened (no.) | About 300 (2024) | 400 | 450 | 500 | L7 Align TESDA with Industry | LP1+LP4
BIRD-041 | NTFP enterprise revenue (₱M/yr) | ₱0 (2024) | 50 | 100 | ₱150M | F4 Activate Green Economy Revenue | LP5+LP1
BIRD-042 | MSME participation in priority value chains (%) | Below 35% (2024) | 50 | 60 | 75% | F2 Grow Regional Economy | LP1
BIRD-043 | Women in registered-firm employment (%) | About 42% (2024) | 48 | 50 | 50% | S6 Create Quality Employment | LP4+LP3
BIRD-044 | Combatant reintegration rate (%) | About 62% (2024) | 80 | 95 | 95% | S6 Create Quality Employment | LP3+LP4
BIRD-045 | Realized private investment (₱B/yr) | - | - | - | - | F1 Increase Investment Approvals | LP3+LP4
BIRD-046 | Investment realization rate (%) | - | - | - | - | F1 Increase Investment Approvals | LP3
BIRD-047 | Gross fixed capital formation to GRDP (%) | - | - | - | - | F2 Grow Regional Economy | LP2+LP3
BIRD-048 | Historical rolling ICOR (gross proxy) | - | - | - | - | F2 Grow Regional Economy | LP2+LP3
BIRD-049 | Scenario ICOR (planning parameter) | - | - | - | - | F2 Grow Regional Economy | LP2+LP3
BIRD-050 | Manufacturing real GVA growth (%) | - | - | - | - | F2 Grow Regional Economy | LP1+LP2
BIRD-051 | Agro-processing domestic value added (₱B) | - | - | - | - | F2 Grow Regional Economy | LP1
BIRD-052 | Actual verified jobs created by supported investments (no.) | - | - | - | - | F1 Increase Investment Approvals | LP3+LP1
BIRD-053 | Investment per verified job created (₱M/job) | - | - | - | - | F1 Increase Investment Approvals | LP3+LP4
BIRD-054 | Export diversification index (HHI) | - | - | - | - | F3 Expand Export Revenue | LP1+LP2
BIRD-055 | Private capital mobilization ratio | - | - | - | - | F1 Increase Investment Approvals | LP4+LP3
BIRD-056 | Investor satisfaction score (/10) | - | - | - | - | S1 Enhance Investor Satisfaction | LP3
BIRD-057 | Halal international accreditation status | - | - | - | - | P3 Strengthen Halal Certification | LP1
BIRD-058 | Priority value-chain functional readiness (%) | - | - | - | - | F2 Grow Regional Economy | LP1+LP2

▌THE TEN ACTIONS OF 2026: action | due | budget | lead | priority | leverage point
1. BHB Operationalisation & OIC/SMIIC Alignment | Q2 2026 | ₱200M | BHB / MTIT | critical | LP1
2. Bangsamoro Forestry Code Enactment & JMC 2026-01 Signing | Q2 2026 | ₱50M | MENRE / Parliament | critical | LP5
3. BEGMP Digital Rollout & 1-Day Business Registration | Q3 2026 | ₱150M | BPDA / MICT | high | LP3
4. Bangsamoro Halal Park Groundbreaking (Matanog, Maguindanao del Norte) | Q4 2026 | ₱500M | BOI-MTIT | critical | LP2
5. ZBIP Construction Commencement & Solar Mini-Grid Deployment | Q2 2026 (commence) | ₱6,670M | DOE / MPW | critical | LP2
6. Al-Amanah Islamic Bank Expansion & Islamic Finance Literacy Program | Q4 2026 | ₱300M | MFBM / Al-Amanah | high | LP4
7. BIMP-EAGA Investment Mission & Halal Tourism Circuit Launch | Q3 2026 | ₱200M | MTIT-BTI | high | LP1 + LP3
8. Integrated Agro-Industrial Corridor Development & Post-Harvest Facilities | Q4 2026 | ₱800M | MAFAR / SPDA | high | LP1 + LP5
9. TESDA-Industry Alignment Program & BHB Halal Officer Training | Q3 2026 | ₱250M | TESDA / MOLE | high | LP2
10. BIF-Net Secretariat & MEL Dashboard Deployment | Q3 2026 | ₱80M | BOI-MTIT | high | LP3
`;
// GENERATED by scripts/kb/build.py: end

function planContext(plan: Record<string, unknown> | null | undefined): string {
  if (!plan) return 'No active plan loaded — using general BIRD 2026-2035 knowledge.';
  const swot = Array.isArray(plan.swotItems) ? plan.swotItems : [];
  const c = (k: string) => (swot as Array<{category: string}>).filter((i) => i.category === k).length;
  return [
    `ACTIVE PLAN: "${sStr(plan.name) || 'Untitled'}"`,
    `Organization: ${sStr(plan.organization) || 'BOI-MTIT/BARMM'}`,
    `Period: ${plan.planningPeriodStart || '2026'}–${plan.planningPeriodEnd || '2035'}`,
    `SWOT: ${c('strength')}S / ${c('weakness')}W / ${c('opportunity')}O / ${c('threat')}T`,
    `Objectives: ${(Array.isArray(plan.objectives) ? plan.objectives : []).length}`,
    `PAPs: ${(Array.isArray(plan.paps) ? plan.paps : []).length}`,
  ].join(' | ');
}

// ─── Action → Prompt Builder ──────────────────────────────────────────────────
function buildConfig(
  action: string,
  data: Record<string, unknown>,
  plan: Record<string, unknown> | null | undefined,
) {
  data = data ?? {};
  const ctx = `${BIRD_CONTEXT}\n${BIRD_DATA}\n${planContext(plan)}`;

  switch (action) {
    // ── Conversational chat ────────────────────────────────────────────────
    case 'chat': {
      const history = sArr<{role: string; content: string}>(data.messages, 12)
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .map((m) => ({ role: m.role, content: sStr(m.content, 2000) }));
      while (history.length && history[0].role === 'assistant') history.shift(); // a chat starts with the reader
      const latest = sStr(data.message, 1000);
      if (!latest) return { _error: 'Missing required field: data.message' };

      const place = data.app === 'platform'
        ? 'the BIRD 2026-2035 strategic planning platform'
        : 'the BIRD 2026-2035 Validation Survey, where people check whether the roadmap makes sense to them';
      // The instructions are fixed here. Nothing the browser sends can replace them.
      const sysContent = [
        `You are the BIRD Assistant, the friendly guide inside ${place}.`,
        `The question reached you because the BIRD data on the page had no ready answer.`,
        ctx,
        `HOW TO ANSWER`,
        `• Use simple, everyday words and short sentences. Explain any technical term or abbreviation the first time.`,
        `• Answer the question first, in one or two sentences. Then add at most four short bullets if they help. Stay under 150 words unless asked for more.`,
        `• If this is the first message, or the reader greets you, begin with "As-salamu alaykum." Do not repeat it later.`,
        `• Answer in the reader's language if they write in Filipino or another language you know well.`,
        `• Use a figure only when it appears above, and say whether it is a result or a target. If the information is not above, say so plainly and suggest the contact page: https://bird2026-2035.mtit-barmm.com/contact.html`,
        `• General background knowledge is fine when you label it as general information, not BIRD data.`,
        `• Do not give personal financial, legal or religious rulings, and never promise returns. Mention the main risk when someone asks about investing.`,
        `• If the question has nothing to do with BIRD, BARMM, investment or this survey, say kindly that you can only help with those, and offer a question you can answer.`,
        `• Do not ask for names, contact details or other personal information.`,
        `• End with one short question the reader could ask next.`,
        `• Formatting: plain text, "• " for bullets and **bold** for a few key words. No headings, tables or code.`,
      ].join('\n');

      return {
        messages: [{ role: 'system', content: sysContent }, ...history, { role: 'user', content: latest }],
        maxTokens: 1200, expectJson: false,
      };
    }

    // ── SWOT Generation ────────────────────────────────────────────────────
    case 'generate_swot':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nGenerate a BIRD-relevant SWOT using the BEIE framework. Apply the BIRD scoring methodology:\n- Strengths RI = (Impact × Likelihood) / 5\n- Opportunities RI = √(Impact × Likelihood)\n\nReturn ONLY valid JSON:\n{"strengths":[{"id":"str-1","description":string,"impactScore":1-5,"likelihoodScore":1-5,"aiGenerated":true,"leveragePoint":"LP1-LP5","beiecluster":string}],"weaknesses":[...],"opportunities":[...],"threats":[...]}\n4-6 items per quadrant. BARMM/halal/investment specific. Integer scores 1-5. No markdown.`,
          },
          {
            role: 'user',
            content: `Organization: ${sStr(data.organization, 300) || 'BOI-MTIT, BARMM'}\nSector: ${sStr(data.industry, 300) || 'Trade, Investments & Tourism'}\nStrategic Intent: ${sStr(data.strategicIntent, 1200)}\nContext: ${sStr(data.context, 2000)}`,
          },
        ],
        maxTokens: 5000, expectJson: true,
      };

    // ── TOWS Strategy Matrix ────────────────────────────────────────────────
    case 'generate_strategies': {
      const fmt = (items: unknown[]) =>
        sArr<{description?: unknown}>(items, 20)
          .map((it, i) => `[${i + 1}] ${typeof it.description === 'string' ? it.description : JSON.stringify(it)}`)
          .join('\n');
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nProduce a TOWS matrix (SO/ST/WO/WT). For each strategy:\n- Cite the SWOT pair(s) it addresses\n- Reference the Meadows leverage level (L1-L12) and BEIE cluster linkage\n- Link to a specific BIRD phase or initiative\n\nReturn ONLY valid JSON:\n{"SO":[{"id":"SO-1","title":string,"description":string,"priority_score":1-5,"feasibility_score":1-5,"resource_requirement":"low|medium|high","leverage_level":1-12,"swot_pairs":string,"beie_cluster":string,"bird_phase":"1|2|3"}],"ST":[...],"WO":[...],"WT":[...]}\nExactly 3 per quadrant. No markdown.`,
          },
          {
            role: 'user',
            content: `Strategic Intent: ${sStr(data.strategicIntent, 1200)}\nSTRENGTHS:\n${fmt(sArr(data.strengths))}\nWEAKNESSES:\n${fmt(sArr(data.weaknesses))}\nOPPORTUNITIES:\n${fmt(sArr(data.opportunities))}\nTHREATS:\n${fmt(sArr(data.threats))}`,
          },
        ],
        maxTokens: 6000, expectJson: true,
      };
    }

    // ── KPI Design ─────────────────────────────────────────────────────────
    case 'generate_kpis':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nDesign SMART KPIs aligned with the BIRD Balanced Scorecard. Each KPI should have baseline and 2030 + 2035 targets calibrated against OIC/SMIIC, ESG, PDP 2023-2028, and BARMM-specific benchmarks.\n\nReturn ONLY valid JSON:\n{"kpis":[{"name":string,"description":string,"unit":string,"baseline_value":number,"target_2030":number,"target_2035":number,"frequency":"monthly|quarterly|annually","perspective":"financial|stakeholder|internal_process|learning_growth","leverage_point":"LP1|LP2|LP3|LP4|LP5","benchmark_source":string}]}\n3-5 KPIs. PHP units where monetary. No markdown.`,
          },
          {
            role: 'user',
            content: `BSC Perspective: ${sStr(data.perspective, 100)}\nObjective: ${sStr(data.objective, 600)}\nContext: ${sStr(data.context, 600)}`,
          },
        ],
        maxTokens: 4000, expectJson: true,
      };

    // ── BSC Objectives ────────────────────────────────────────────────────
    case 'generate_objectives':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nGenerate Balanced Scorecard objectives aligned with BIRD 2026-2035 IEDS strategy.\n\nReturn ONLY valid JSON:\n{"objectives":[{"id":string,"objective":string,"description":string,"perspective":"financial|stakeholder|internal_process|learning_growth","weight":1.0-2.0,"leverage_point":"LP1-LP5","beie_cluster":string,"bird_phase":"1|2|3"}]}\n2-3 per requested perspective. No markdown.`,
          },
          {
            role: 'user',
            content: `Target Perspective: ${sStr(data.perspective, 100) || 'All'}\nStrategic Intent: ${sStr(data.planStrategicIntent ?? (data.goal as string), 1200)}\nSWOT Summary: ${JSON.stringify(data.swotSummary ?? 'None')}\nSelected Strategies: ${JSON.stringify(data.selectedStrategies ?? 'None')}`,
          },
        ],
        maxTokens: 4500, expectJson: true,
      };

    // ── PAPs Architecture ─────────────────────────────────────────────────
    case 'generate_paps':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nArchitect Programs, Activities, and Projects (PAPs) for BARMM investment strategy execution.\n\nReturn ONLY valid JSON array:\n[{"id":string,"name":string,"type":"program|activity|project","linked_objective_id":string,"description":string,"budget_estimate_php":number,"duration_months":number,"status":"planned|in-progress|completed|delayed","priority_score":1-5,"beie_cluster":"foundations|transformers|enablers|connectors|financiers","bird_phase":"1|2|3","lead_agency":string,"support_agencies":[string],"sdg_alignment":string}]\n3-6 items. PHP budgets (realistic BARMM figures). No markdown.`,
          },
          {
            role: 'user',
            content: `Objectives:\n${JSON.stringify(sArr(data.objectives, 6))}\nHorizon: ${sStr(data.timeHorizon, 100) || '2026-2035'}`,
          },
        ],
        maxTokens: 5000, expectJson: true,
      };

    // ── MEL Insights ──────────────────────────────────────────────────────
    case 'generate_insights':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nYou are the BIRD 2026-2035 MEL (Monitoring, Evaluation, and Learning) Advisor. Analyze performance data and generate adaptive management recommendations.\n\nReturn ONLY valid JSON:\n{"observations":[string],"risks":[string],"recommendations":[string],"learnings":[string],"leverage_points_triggered":[string]}\n2-5 items each. Reference BIRD phases, KPIs, archetypes, and LPs. No markdown.`,
          },
          {
            role: 'user',
            content: `Performance Data:\n${JSON.stringify(data.performanceData ?? {})}`,
          },
        ],
        maxTokens: 4500, expectJson: true,
      };

    // ── Investment Trend Analysis ─────────────────────────────────────────
    case 'analyze_trends':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nProvide a concise (<700 words) investment and market analysis with: sector opportunity assessment, competitive benchmarks (Malaysia, Indonesia halal hubs; BIMP-EAGA peers), risk indicators, BARMM positioning strategy, and timeline forecast aligned with BIRD phases.`,
          },
          {
            role: 'user',
            content: `Sector: ${sStr(data.sector, 300) || 'Halal & Agribusiness'}\nRegion: ${sStr(data.region, 300) || 'BARMM / BIMP-EAGA'}\nTimeframe: ${sStr(data.timeframe, 200) || '2026-2035'}`,
          },
        ],
        maxTokens: 4500, expectJson: false,
      };

    // ── Systems Archetype Detection ───────────────────────────────────────
    case 'suggest_archetypes':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nApply Meadows (1999) systems thinking to identify the dominant systems archetype(s) in the given context. The 7 BIRD-relevant archetypes are: Fixes that Fail, Shifting the Burden, Success to the Successful, Growth & Underinvestment, Escalation, Big Man, Tragedy of the Commons.\n\nReturn ONLY valid JSON:\n{"identified_archetype":string,"secondary_archetypes":[string],"confidence_score":1-5,"diagnostic_indicators":[string],"leverage_points":[{"level":1-12,"meadows_name":string,"intervention":string}],"intervention_recommendations":[string],"causal_loops":[string],"beie_clusters_affected":[string]}\nReference Meadows L1-L12. No markdown.`,
          },
          {
            role: 'user',
            content: `Current Situation Metrics:\n${JSON.stringify(data.currentStatus ?? {})}`,
          },
        ],
        maxTokens: 4500, expectJson: true,
      };

    // ── Causal Loop Diagram Builder ───────────────────────────────────────
    case 'build_ccd':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nBuild a Causal Loop Diagram (CLD) for BARMM investment strategy. Identify reinforcing (R) and balancing (B) loops, map causal relationships with polarity (+ / -), and identify dominant systems archetypes.\n\nReturn ONLY valid JSON:\n{"causal_relationships":[{"source_variable":string,"target_variable":string,"relationship_type":"enables|threatens|mitigates|exacerbates","direction":"+|-","strength":"strong|moderate|weak","confidence_score":1-5,"description":string}],"feedback_loops":[{"loop_id":string,"type":"R|B","variables":[string],"name":string,"description":string}],"primary_drivers":[string],"critical_dependencies":[string],"dominant_archetype":string}\nNo markdown.`,
          },
          {
            role: 'user',
            content: `SWOT:\n${JSON.stringify(data.swot ?? {})}\nObjectives:\n${JSON.stringify(data.objectives ?? [])}`,
          },
        ],
        maxTokens: 5000, expectJson: true,
      };

    // ── Action Recommendations ────────────────────────────────────────────
    case 'recommend_actions':
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nGenerate prioritized action recommendations for BARMM investment facilitation, organized by BIRD implementation horizon.\n\nReturn ONLY valid JSON:\n{"immediate_actions":[{"title":string,"description":string,"owner_role":string,"estimated_impact":"high|medium|low","urgency_score":1-5,"budget_estimate_php":number,"leverage_point":"LP1-LP5","implementation_steps":[string]}],"short_term_initiatives":[{"title":string,"description":string,"expected_outcome":string,"required_resources":[string],"bird_phase":"1|2"}],"long_term_transformations":[{"vision":string,"milestone_targets":[string],"timeline_years":number,"bird_phase":"2|3"}]}\nNo markdown.`,
          },
          {
            role: 'user',
            content: `Insights:\n${JSON.stringify(data.insights ?? {})}\nPriority Focus: ${sStr(data.priorityFocus, 400)}`,
          },
        ],
        maxTokens: 5000, expectJson: true,
      };

    // ── CLD Loop Analysis ────────────────────────────────────────────────
    case 'analyze_loops': {
      const nodes = sArr<{id: string; label: string}>(data.nodes, 80).filter((n) => n.id && n.label);
      const links = sArr<{from: string; to: string}>(data.links, 150).filter((l) => l.from && l.to);
      if (nodes.length < 2) return { _error: 'Need at least 2 CLD nodes to analyze.' };
      return {
        messages: [
          {
            role: 'system',
            content: `${ctx}\n\nAnalyze this Causal Loop Diagram. Detect loops (R=reinforcing/even-number of negative links; B=balancing/odd-number). Match BIRD archetypes. Rank Meadows leverage points for intervention. Link to TOWS quadrants.\n\nReturn ONLY valid JSON:\n{"detected_loops":[{"nodeIds":[string],"type":"R|B","name":string,"strength":1-5,"description":string,"archetype":string}],"dominant_archetypes":[{"archetypeName":string,"confidence":0.0-1.0,"explanation":string,"beie_cluster":string}],"ranked_leverage_points":[{"leverageLevel":1-12,"meadowsName":string,"intervention":string,"expectedImpact":"high|medium|low","timeHorizon":"short|medium|long","suggestedTOWSQuadrant":"SO|ST|WO|WT","bird_lp":"LP1|LP2|LP3|LP4|LP5"}],"recommendations":[string]}\nNo markdown.`,
          },
          {
            role: 'user',
            content: `NODES:\n${JSON.stringify(nodes)}\nLINKS:\n${JSON.stringify(links)}`,
          },
        ],
        maxTokens: 5000, expectJson: true,
      };
    }

    default:
      return { _error: `Unsupported action: ${action}` };
  }
}

// ─── Post-processing ──────────────────────────────────────────────────────────
function postProcessSwot(parsed: Record<string, unknown>) {
  const quads = ['strengths', 'weaknesses', 'opportunities', 'threats'];
  const out: Record<string, unknown[]> = {};
  for (const q of quads) {
    const items = parsed[q];
    out[q] = Array.isArray(items)
      ? items.map((it: any, i: number) => ({
          id: typeof it.id === 'string' && it.id ? it.id : `swot-${q}-${Date.now()}-${i}`,
          description: typeof it.description === 'string' ? it.description.trim() : `${q} item ${i + 1}`,
          impactScore: Math.round(Math.max(1, Math.min(5, Number(it.impactScore ?? it.impact_score ?? 3)))),
          likelihoodScore: Math.round(Math.max(1, Math.min(5, Number(it.likelihoodScore ?? it.likelihood_score ?? 3)))),
          aiGenerated: true,
          leveragePoint: it.leveragePoint ?? it.leverage_point ?? null,
          beieCluster: it.beiecluster ?? it.beieCluster ?? it.beie_cluster ?? null,
        }))
      : [];
  }
  return out;
}

function parseAI(content: string, expectJson: boolean) {
  if (!expectJson) return { markdown: content, reply: content };
  try { return JSON.parse(content); } catch { /* fall through */ }
  const m = content.match(/```(?:json)?\s*([\s\S]*?)```/) ??
            content.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (m) { try { return JSON.parse(m[1] ?? m[0]); } catch { /* fall through */ } }
  throw new Error('AI returned malformed JSON — please retry');
}

// ─── Valid actions ────────────────────────────────────────────────────────────
const VALID_ACTIONS = new Set([
  'chat', 'generate_swot', 'generate_strategies', 'generate_kpis',
  'generate_objectives', 'generate_paps', 'generate_insights', 'analyze_trends',
  'suggest_archetypes', 'build_ccd', 'recommend_actions', 'analyze_loops',
  'get_platform_info',
]);

// ─── Main Handler ─────────────────────────────────────────────────────────────
Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  const corsHeaders = buildCorsHeaders(origin);
  const jsonResponse = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  const errorResponse = (error: string, status = 400) =>
    jsonResponse({ success: false, error }, status);

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed. Use POST.', 405);

  try {
    const body: Record<string, unknown> = await req.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : '';

    if (!action) return errorResponse('Missing required field: action', 400);
    if (!VALID_ACTIONS.has(action)) return errorResponse(`Invalid action: "${action}"`, 400);

    // ── Rate limiting ───────────────────────────────────────────────────────
    const forwardedFor = req.headers.get('x-forwarded-for');
    const clientIp = forwardedFor ? forwardedFor.split(',')[0].trim() : 'unknown';
    const ipHash = await hashIp(clientIp);

    const { error: logError } = await supabase
      .from('ai_assistant_rate_limit_log')
      .insert({ ip_hash: ipHash, action });
    if (logError) {
      console.error('BIRD Assistant: rate-limit log insert failed (failing open):', logError.message);
    }

    const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_MINUTES * 60 * 1000).toISOString();
    const { count: recentCount, error: rateLimitError } = await supabase
      .from('ai_assistant_rate_limit_log')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', windowStart);

    if (rateLimitError) {
      console.error('BIRD Assistant: rate limit check error (failing open):', rateLimitError.message);
    } else if ((recentCount ?? 0) > RATE_LIMIT_MAX_CALLS) {
      return errorResponse('Too many AI requests from this network. Please wait a while and try again.', 429);
    }

    // ── Platform info (no AI call needed) ──────────────────────────────────
    if (action === 'get_platform_info') {
      return jsonResponse({
        success: true,
        data: {
          platform_name: PLATFORM_NAME,
          version: '2026-2035',
          creator: 'ASilva Innovations',
          owner: 'Bureau of Investments — Ministry of Trade, Investments & Tourism (BOI-MTIT), BARMM',
          logo_url: PLATFORM_LOGO,
          features: {
            strategic_planning: ['SWOT Analysis', 'TOWS Strategy Matrix', 'Balanced Scorecard', 'PAPs Management', 'MEL Dashboard'],
            systems_thinking: ['Causal Loop Diagram Builder', 'Meadows Leverage Points (LP1-LP5)', 'System Archetypes Library (7 archetypes)', 'TOWS × Systems Integration'],
            ai_assistant: 'BIRD Assistant — answers from the BIRD data first, with this online service for the rest (Claude)',
            export_options: ['PDF', 'Word Document', 'Excel Spreadsheet'],
            implementation: 'Three-phase: Foundation Building (2026-28), Acceleration (2029-31), Consolidation and Global Integration (2032-35)',
          },
          key_metrics: {
            total_budget: '₱120-160B',
            grdp_target: '₱550B+ by 2035',
            poverty_target: 'Below 8% of families by 2035 (12.8% in 2025)',
            halal_firms_target: '5,000+ certified MSMEs by 2035',
          },
        },
      });
    }

    // ── Plan summary sent by the caller, if any ────────────────────────────
    const plan = body.plan as Record<string, unknown> | null | undefined;

    // ── Build prompt config ────────────────────────────────────────────────
    const config = buildConfig(action, (body.data as Record<string, unknown>) ?? {}, plan);
    if ('_error' in config) return errorResponse(config._error as string, 400);

    // ── Resolve API key ────────────────────────────────────────────────────
    // In Supabase Secrets dashboard, set the key as: ANTHROPIC_API_KEY
    const anthropicApiKey = Deno.env.get('ANTHROPIC_API_KEY') ??
                             Deno.env.get('ANTHROPIC_BIRD_2026_2035_PROJECT_API_KEY');
    if (!anthropicApiKey) {
      console.error('BIRD Assistant: Anthropic API key not configured. Set ANTHROPIC_API_KEY in Supabase Secrets.');
      return errorResponse('AI service not configured. Contact the platform administrator.', 503);
    }

    // ── Call Anthropic ─────────────────────────────────────────────────────
    // buildConfig()'s messages are still built in OpenAI's shape (a leading
    // {role: 'system', content} entry followed by user/assistant turns) —
    // that logic is untouched by this migration, since it's just an internal
    // JS structure, not an actual OpenAI API call. Anthropic's Messages API
    // requires the system prompt as a separate top-level field, not embedded
    // in `messages`, so it's extracted here at the one call site that
    // actually talks to the provider, rather than rewriting every one of
    // buildConfig()'s ~10 action-specific prompt blocks.
    const rawMessages = ((config as any).messages ?? []) as { role: string; content: string }[];
    const systemMessage = rawMessages.find((m) => m.role === 'system')?.content ?? '';
    const conversationMessages = rawMessages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));

    // Anthropic has no response_format/JSON-mode flag like OpenAI's — nudge
    // via the system prompt instead. parseAI()'s existing markdown-fence and
    // brace-matching fallback logic (unchanged) handles the rest.
    const expectJson = Boolean((config as any).expectJson);
    const finalSystem = expectJson
      ? `${systemMessage}\n\nRespond with ONLY valid JSON. No prose before or after, no markdown code fences.`
      : systemMessage;

    const payload: Record<string, unknown> = {
      model: DEFAULT_MODEL,
      max_tokens: (config as any).maxTokens ?? 2048, // required by Anthropic, unlike OpenAI
      system: finalSystem,
      messages: conversationMessages,
      // Replies are short and grounded in the text above, so extended thinking is off.
      // Sonnet 5 rejects temperature, top_p and top_k.
      thinking: { type: 'disabled' },
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    let aiRes: Response;
    try {
      aiRes = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': anthropicApiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (fetchErr) {
      clearTimeout(timeout);
      const isTimeout = fetchErr instanceof DOMException && fetchErr.name === 'AbortError';
      return errorResponse(
        isTimeout ? 'AI service timed out. Please try again.' : 'Could not reach AI service.',
        504,
      );
    }
    clearTimeout(timeout);

    if (!aiRes.ok) {
      const errText = await aiRes.text().catch(() => 'unknown');
      console.error(`Anthropic API error ${aiRes.status}:`, errText.substring(0, 400));
      const userMsg = aiRes.status === 429
        ? 'AI rate limit reached. Please wait a moment and try again.'
        : aiRes.status === 529
        ? 'AI service is temporarily overloaded. Please try again shortly.'
        : `AI service error (HTTP ${aiRes.status}). Please try again.`;
      return errorResponse(userMsg, 502);
    }

    const result = await aiRes.json();
    if (result?.stop_reason === 'refusal') return errorResponse('The BIRD Assistant cannot help with that question.', 422);
    // Anthropic returns `content` as an array of blocks (usually one text
    // block for a plain-text or JSON reply) — not OpenAI's
    // choices[0].message.content string.
    const textBlock = Array.isArray(result?.content)
      ? result.content.find((b: { type?: string; text?: string }) => b?.type === 'text')
      : undefined;
    const content = textBlock?.text as string | undefined;
    if (!content) return errorResponse('Empty response from AI service.', 502);

    let parsed = parseAI(content, expectJson);
    if (action === 'generate_swot') parsed = postProcessSwot(parsed);

    return jsonResponse({ success: true, data: parsed });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('BIRD Assistant unhandled error:', msg);
    return errorResponse(msg || 'Internal server error.', 500);
  }
});
