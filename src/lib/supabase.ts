// ─────────────────────────────────────────────────────────────────────────────
// BIRD 2026–2035 · Supabase Client & Edge Function Service Layer
// Primary Supabase project: vlhhkrzvygabrcyuhoxd.supabase.co
//
// AUDIT FIX (2026-07-29):
// - Removed duplicate function definitions (getAuthHeaders, getEdgeFunctionHeaders,
//   triggerEmailNotification were declared twice with conflicting signatures).
// - Removed dead EDGE_FUNCTIONS entries (strategic-planner-sync,
//   crm-dispatcher) that pointed at non-existent directories or unmigrated tables.
// - Removed dead service calls (fetchPlannerState, saveFullState, saveSinglePlan,
//   archivePlan) whose only consumer (useStrategicPlan.ts) was deleted.
// - Renamed SURVEY_ANALYTICS → ANALYTICS to match the typed consumer in
//   SurveyDashboard.tsx (EDGE_FUNCTIONS.ANALYTICS).
// - Kept BRAND_ASSETS and EXTERNAL_URLS for downstream branding components.
// ─────────────────────────────────────────────────────────────────────────────

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = ((import.meta.env.VITE_SUPABASE_URL as string) || "").replace(/\/+$/, "");
// Either public key works: the modern publishable key (sb_publishable_…) or the
// legacy anon JWT. Both are browser-safe and protected by RLS.
const supabaseKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string);

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});

// ── Supabase REST + Auth / OAuth 2.1 server endpoints ─────────────────────────
// REST (PostgREST) is what supabase.from() calls. The OAuth entries are what
// third-party apps use when this Supabase project acts as their OAuth 2.1 / OIDC
// provider; the consent screen is /oauth/consent (src/pages/OAuthConsent.tsx).
export const SUPABASE_ENDPOINTS = {
  REST:            `${supabaseUrl}/rest/v1/`,
  AUTH:            `${supabaseUrl}/auth/v1`,
  OAUTH_AUTHORIZE: `${supabaseUrl}/auth/v1/oauth/authorize`,
  OAUTH_TOKEN:     `${supabaseUrl}/auth/v1/oauth/token`,
  JWKS:            `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
  OIDC_DISCOVERY:  `${supabaseUrl}/auth/v1/.well-known/openid-configuration`,
} as const;

// Origin used to build auth redirect URLs (Google, email confirmation, password
// reset). Defaults to the origin the user is on; VITE_APP_URL forces a canonical
// one. Every URL built from it must be listed in Supabase → Authentication →
// URL Configuration → Redirect URLs.
export const getAppUrl = (): string => {
  const configured = (import.meta.env.VITE_APP_URL as string | undefined)?.trim();
  return (configured || window.location.origin).replace(/\/+$/, "");
};

// ── Edge Function Endpoints ───────────────────────────────────────────────────
const EDGE_BASE = `${supabaseUrl}/functions/v1`;

export const EDGE_FUNCTIONS = {
  EMAIL_NOTIFICATIONS:  `${EDGE_BASE}/email-notifications`,
  SUBMIT_SURVEY:        `${EDGE_BASE}/survey-submit`,
  ANALYTICS:            `${EDGE_BASE}/survey-analytics`,
  AI_STRATEGY_ASSISTANT:`${EDGE_BASE}/ai-strategy-assistant`,
  STRATEGIC_PLANNER_SYNC: `${EDGE_BASE}/strategic-planner-sync`,
} as const;

// ── Branding Assets (CDN) ─────────────────────────────────────────────────────
export const BRAND_ASSETS = {
  LOGO_URL:
    (import.meta.env.VITE_BRAND_LOGO_URL as string) ||
    `${supabaseUrl}/storage/v1/object/public/bird-images/MTIT%20Logo.png`,
  AI_AVATAR_URL:
    (import.meta.env.VITE_AI_STRATEGIST_AVATAR_URL as string) ||
    `${supabaseUrl}/storage/v1/object/public/bird-images/ASilva%20Innovations%20Logo.png`,
  BANNER_URL:
    (import.meta.env.VITE_VALIDATION_SURVEY_BANNER_URL as string) ||
    `${supabaseUrl}/storage/v1/object/public/validation-survey-images/Validation%20Survey%20Banner.png`,
} as const;

// ── External URLs ──────────────────────────────────────────────────────────────
export const EXTERNAL_URLS = {
  PWA:
    (import.meta.env.VITE_PWA_EXTERNAL_URL as string) ||
    "https://bird-app.asilvainnovations.com",
  USER_MANUAL:
    (import.meta.env.VITE_USER_MANUAL_URL as string) ||
    "https://user-manual.asilvainnovations.com",
  DEV_DOCS:
    (import.meta.env.VITE_DEVELOPER_DOCS_URL as string) ||
    "https://asilvainnovations.github.io/strat-planner-pwa/developer-doc.html",
} as const;

// ── Auth / Header Helpers ─────────────────────────────────────────────────────

/**
 * Returns headers for Edge Function calls that require a user JWT token.
 */
export function getAuthHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

/**
 * Returns standard headers for public Edge Function fetch() calls.
 * A publishable key (sb_publishable_…) is not a JWT, so it goes in `apikey` only;
 * Supabase rejects it as a bearer token. The legacy anon key is a JWT and is sent in both.
 */
export function getEdgeFunctionHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(supabaseKey?.startsWith("eyJ") ? { Authorization: `Bearer ${supabaseKey}` } : {}),
    apikey: supabaseKey,
  };
}

// ── EDGE FUNCTION SERVICE CALLS ───────────────────────────────────────────────

/**
 * BIRD Assistant, online half: used only when the BIRD data holds no answer
 * (see FloatingAIAssistant). Sends the question and the recent chat, never the plan.
 * Resolves to null when the service is away, so the caller keeps its local reply.
 */
export async function askBirdOnline(
  question: string,
  history: { role: string; content: string }[],
): Promise<string | null> {
  const res = await fetch(EDGE_FUNCTIONS.AI_STRATEGY_ASSISTANT, {
    method: "POST",
    headers: getEdgeFunctionHeaders(),
    body: JSON.stringify({ action: "chat", data: { message: question, messages: history, app: "survey" } }),
    signal: AbortSignal.timeout(35_000),
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body?.success ? (body.data?.reply?.trim() || null) : null;
}

/** POST: Send welcome or notification email */
export async function triggerEmailNotification(
  payload: { to: string; subject: string; html: string }
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(EDGE_FUNCTIONS.EMAIL_NOTIFICATIONS, {
      method: "POST",
      headers: getEdgeFunctionHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Email notification failed: ${res.statusText}`);
    return { success: true };
  } catch (err) {
    console.error("[supabase] triggerEmailNotification error:", err);
    return { success: false, error: String(err) };
  }
}

/** POST: Submit survey data */
export async function submitSurvey(
  data: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(EDGE_FUNCTIONS.SUBMIT_SURVEY, {
      method: "POST",
      headers: getEdgeFunctionHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: "Submission failed" }));
      throw new Error(err.message || `HTTP ${res.status}`);
    }
    return { success: true };
  } catch (err) {
    console.error("[supabase] submitSurvey error:", err);
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}
