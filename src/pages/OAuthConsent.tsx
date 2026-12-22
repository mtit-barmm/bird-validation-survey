// src/pages/OAuthConsent.tsx
// <survey origin>/oauth/consent
//
// Consent screen for THIRD-PARTY apps that use this Supabase project as an
// OAuth 2.1 / OIDC provider. It is NOT part of "Sign in with Google" (that is
// Supabase → Google → back to this app). Flow:
//   1. A third-party client sends the browser to
//        <project>/auth/v1/oauth/authorize?client_id=…&code_challenge=…(PKCE)…&state=…
//   2. Supabase validates client_id / redirect_uri / PKCE, then redirects here
//        with ?authorization_id=<id>   (Dashboard → Authentication → OAuth Server
//        → Authorization Path must be "/oauth/consent").
//   3. We show who is asking for what; Approve / Deny call Supabase, which
//        returns the client's redirect_url carrying the code + the ORIGINAL
//        state (or error=access_denied). We forward the browser there verbatim —
//        state and PKCE are handled by Supabase and the client, never by us.
// This route is wrapped in <RequireAuth>, so the user is signed in (and the
// authorization_id is preserved across a Google round-trip via sessionStorage).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';

type Details = {
  authorization_id: string;
  redirect_uri: string;
  client: { id: string; name: string; uri?: string; logo_uri?: string };
  user: { id: string; email: string };
  scope: string;
};

type ViewState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'consent'; details: Details }
  | { kind: 'redirecting' };

const SCOPE_LABELS: Record<string, string> = {
  openid: 'Verify your identity',
  profile: 'View your basic profile (name, picture)',
  email: 'View your email address',
  phone: 'View your phone number',
};

/** Only http(s) URLs may be followed (blocks javascript:/data: redirect payloads). */
function followRedirect(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    window.location.assign(parsed.toString());
    return true;
  } catch {
    return false;
  }
}

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('expired')) return 'This authorization request has expired. Please return to the application and try again.';
  if (m.includes('not found') || m.includes('invalid')) return 'This authorization request is invalid or has already been used. Please return to the application and try again.';
  return message;
}

export default function OAuthConsent() {
  const [params] = useSearchParams();
  const authorizationId = params.get('authorization_id');
  const [state, setState] = useState<ViewState>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!authorizationId) {
      setState({ kind: 'error', message: 'Missing authorization request. Start the sign-in from the application you are trying to connect.' });
      return;
    }
    (async () => {
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (!active) return;
      if (error || !data) {
        setState({ kind: 'error', message: friendlyError(error?.message ?? 'Could not load the authorization request.') });
      } else if ('authorization_id' in data) {
        setState({ kind: 'consent', details: data as Details });
      } else if (followRedirect(data.redirect_url)) {
        setState({ kind: 'redirecting' }); // user already consented to these scopes
      } else {
        setState({ kind: 'error', message: 'Received an invalid redirect from the authorization server.' });
      }
    })().catch((err) => {
      if (active) setState({ kind: 'error', message: friendlyError(err instanceof Error ? err.message : 'Unexpected error.') });
    });
    return () => {
      active = false;
    };
  }, [authorizationId]);

  const decide = async (approve: boolean) => {
    if (!authorizationId) return;
    setBusy(true);
    try {
      const opts = { skipBrowserRedirect: true };
      const { data, error } = approve
        ? await supabase.auth.oauth.approveAuthorization(authorizationId, opts)
        : await supabase.auth.oauth.denyAuthorization(authorizationId, opts);
      if (error || !data?.redirect_url || !followRedirect(data.redirect_url)) {
        setState({ kind: 'error', message: friendlyError(error?.message ?? 'Could not complete the decision.') });
        setBusy(false);
        return;
      }
      setState({ kind: 'redirecting' });
    } catch (err) {
      setState({ kind: 'error', message: friendlyError(err instanceof Error ? err.message : 'Unexpected error.') });
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#011a12] text-[#ecfdf5] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#C9A84C]/20 bg-gradient-to-b from-[#022c22] to-[#011a12] p-8 shadow-2xl">
        {state.kind === 'loading' && (
          <div className="text-center" role="status" aria-label="Loading authorization request">
            <div className="w-10 h-10 mx-auto mb-4 border-2 border-[#C9A84C] border-t-transparent rounded-full animate-spin" />
            <p className="text-[#a3bfb3] text-sm">Loading authorization request…</p>
          </div>
        )}

        {state.kind === 'redirecting' && (
          <p className="text-center text-[#a3bfb3] text-sm" role="status">Returning you to the application…</p>
        )}

        {state.kind === 'error' && (
          <div className="text-center" role="alert">
            <h1 className="text-xl font-bold mb-2">Authorization failed</h1>
            <p className="text-[#a3bfb3] text-sm mb-5">{state.message}</p>
            <a
              href="/"
              className="inline-block px-4 py-2 rounded-lg bg-[#C9A84C] text-[#011a12] font-semibold text-sm hover:bg-[#C9A84C]/90 transition-all"
            >
              Back to BIRD
            </a>
          </div>
        )}

        {state.kind === 'consent' && (
          <>
            <div className="text-center mb-6">
              {state.details.client.logo_uri && (
                <img
                  src={state.details.client.logo_uri}
                  alt=""
                  className="w-14 h-14 rounded-xl mx-auto mb-3 object-contain bg-white/5"
                  referrerPolicy="no-referrer"
                />
              )}
              <h1 className="text-xl font-bold mb-1">Authorize {state.details.client.name}</h1>
              <p className="text-[#a3bfb3] text-sm">
                wants to access your BIRD account
                <br />
                <span className="text-[#ecfdf5]">{state.details.user.email}</span>
              </p>
            </div>

            <div className="rounded-lg border border-white/10 bg-white/5 p-4 mb-4">
              <p className="text-xs uppercase tracking-wider text-[#C9A84C]/80 mb-2">This will allow the application to</p>
              <ul className="space-y-1.5 text-sm">
                {state.details.scope
                  .split(' ')
                  .filter(Boolean)
                  .map((s) => (
                    <li key={s} className="flex gap-2">
                      <span aria-hidden="true" className="text-[#C9A84C]">•</span>
                      {SCOPE_LABELS[s] ?? s}
                    </li>
                  ))}
              </ul>
            </div>

            <p className="text-xs text-[#a3bfb3] mb-6 break-all">
              You will be redirected to {new URL(state.details.redirect_uri).origin}. Only approve if you trust this application.
            </p>

            <div className="flex gap-3">
              <button
                onClick={() => decide(false)}
                disabled={busy}
                className="flex-1 px-4 py-2.5 rounded-lg border border-white/20 text-sm font-semibold hover:bg-white/10 disabled:opacity-50 transition-all"
              >
                Deny
              </button>
              <button
                onClick={() => decide(true)}
                disabled={busy}
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#C9A84C] text-[#011a12] text-sm font-semibold hover:bg-[#C9A84C]/90 disabled:opacity-50 transition-all"
              >
                {busy ? 'Working…' : 'Approve'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
