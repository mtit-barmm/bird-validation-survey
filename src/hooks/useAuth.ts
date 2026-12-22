import { useState, useEffect, useCallback } from 'react';
import { supabase, getAppUrl } from '@/lib/supabase';
import { User, Session } from '@supabase/supabase-js';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  organization: string | null;
  job_title: string | null;
  phone: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
  notification_preferences: Record<string, boolean> | null;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
}

/** sessionStorage key holding the in-app path to return to after a Google round-trip. */
const POST_AUTH_REDIRECT_KEY = 'bird-survey:post-auth-redirect';

/** Same-origin absolute paths only ("/x?y=1"); blocks "//evil.com" open redirects. */
function safeInternalPath(candidate: string | null | undefined, fallback = '/'): string {
  if (!candidate) return fallback;
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) return fallback;
  return candidate;
}

/**
 * Called once a session exists after an OAuth redirect: if the user started
 * Google sign-in from a deeper page (e.g. /oauth/consent?authorization_id=…),
 * send them back there.
 */
function returnToPostAuthPath() {
  try {
    const stored = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
    if (!stored) return;
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    const target = safeInternalPath(stored);
    const here = `${window.location.pathname}${window.location.search}`;
    if (target !== here) window.location.replace(target);
  } catch {
    /* storage unavailable — stay on the landing page */
  }
}

/**
 * Only consumed by <AuthProvider> (src/contexts/AuthContext.tsx), which calls it
 * ONCE at the app root. Components must use useAuthContext(), never this hook,
 * or they get a second Supabase subscription and a second copy of auth state.
 */
export const useAuth = () => {
  const [authState, setAuthState] = useState<AuthState>({
    user: null,
    session: null,
    profile: null,
    isLoading: true,
    isAuthenticated: false,
    isAdmin: false,
  });

  const checkAdmin = useCallback(async (email: string): Promise<boolean> => {
    try {
      const { data } = await supabase
        .from('admins')
        .select('email')
        .eq('email', email.toLowerCase())
        .maybeSingle();
      return !!data;
    } catch {
      return false;
    }
  }, []);

  const fetchProfile = useCallback(async (userId: string, email: string) => {
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!data) {
        const { data: newProfile } = await supabase
          .from('user_profiles')
          .insert({
            id: userId,
            email,
            full_name: null,
            organization: null,
            job_title: null,
            phone: null,
            avatar_url: null,
            notification_preferences: {
              welcome_email: true,
              kpi_alerts: true,
              weekly_digest: true,
              stale_plan_reminders: true,
            },
          })
          .select()
          .maybeSingle();
        return newProfile as UserProfile;
      }

      if (error) throw error;
      return data as UserProfile;
    } catch (error) {
      console.error('Error fetching/creating profile:', error);
      return null;
    }
  }, []);

  const logVisit = useCallback(async (userId: string | null) => {
    try {
      // visit_logs columns: user_id, page, referrer, user_agent, ip_address.
      // (The old payload sent email/device/location, which do not exist, so
      // every insert failed silently.)
      await supabase.from('visit_logs').insert({
        user_id: userId,
        page: window.location.pathname,
        referrer: document.referrer || null,
        user_agent: navigator.userAgent,
      });
    } catch {
      // best-effort logging
    }
  }, []);

  // ── Transactional email (best-effort, never blocks auth) ───────────────────
  // Posts to the email-notifications Edge Function. The payload shape here
  // — { type: 'welcome', email, name } — matches WelcomePayload in
  // supabase/functions/email-notifications/index.ts exactly; the previous
  // version of this function sent `{ to: email }`, which the Edge Function's
  // `if (!payload.email)` check would have silently rejected every time.
  const sendWelcomeEmail = useCallback(async (email: string, name?: string) => {
    try {
      // invoke() sends the signed-in user's token; the function rejects calls without one.
      await supabase.functions.invoke('email-notifications', {
        body: {
          type: 'welcome',
          email,
          name: name || email.split('@')[0],
        },
      });
    } catch {
      // Silently fail — email is not critical for signup/login completion
    }
  }, []);

  // Google sign-up never passes through signUp(), so the welcome email for a
  // Google account is sent from the auth listener. SIGNED_IN also fires for
  // returning users and on session restore, so only send it when this is the
  // account's first sign-in (created_at ≈ last_sign_in_at) and only once per
  // browser.
  const sendWelcomeEmailIfFirstSession = useCallback((user: User, fullName: string | null) => {
    const created = user.created_at ? Date.parse(user.created_at) : NaN;
    const lastIn = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : NaN;
    if (!Number.isFinite(created) || !Number.isFinite(lastIn) || Math.abs(lastIn - created) > 60_000) return;
    if (!user.email) return;
    try {
      const key = `bird-survey:welcome-sent:${user.id}`;
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      /* storage unavailable — the 60 s window still bounds duplicates */
    }
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    sendWelcomeEmail(user.email, fullName || (meta.full_name as string) || (meta.name as string) || undefined);
  }, [sendWelcomeEmail]);

  useEffect(() => {
    const initAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const profile = await fetchProfile(session.user.id, session.user.email ?? '');
          const isAdmin = session.user.email ? await checkAdmin(session.user.email) : false;
          setAuthState({
            user: session.user,
            session,
            profile,
            isLoading: false,
            isAuthenticated: true,
            isAdmin,
          });
          logVisit(session.user.id);
          // A Google redirect is completed by supabase-js during start-up,
          // before the listener below exists, so its SIGNED_IN is not seen there.
          sendWelcomeEmailIfFirstSession(session.user, profile?.full_name ?? null);
          returnToPostAuthPath();
        } else {
          setAuthState({
            user: null, session: null, profile: null,
            isLoading: false, isAuthenticated: false, isAdmin: false,
          });
          logVisit(null);
        }
      } catch (error) {
        console.error('Error initializing auth:', error);
        setAuthState((prev) => ({ ...prev, isLoading: false }));
      }
    };

    initAuth();

    // supabase-js holds an internal lock while this callback runs. Awaiting
    // another Supabase call inside it (profile fetch, admin check) can hang
    // sign-in, so the work is deferred with setTimeout(0) as Supabase advises.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'INITIAL_SESSION') return; // handled by initAuth()
        setTimeout(async () => {
          if (session?.user) {
            const u = session.user;
            const profile = await fetchProfile(u.id, u.email ?? '');
            const isAdmin = u.email ? await checkAdmin(u.email) : false;
            setAuthState({
              user: u, session, profile,
              isLoading: false, isAuthenticated: true, isAdmin,
            });
            if (event === 'SIGNED_IN') {
              sendWelcomeEmailIfFirstSession(u, profile?.full_name ?? null);
              returnToPostAuthPath();
            }
          } else {
            setAuthState({
              user: null, session: null, profile: null,
              isLoading: false, isAuthenticated: false, isAdmin: false,
            });
          }
        }, 0);
      }
    );

    return () => { subscription.unsubscribe(); };
  }, [fetchProfile, checkAdmin, logVisit, sendWelcomeEmailIfFirstSession]);

  const signUp = async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${getAppUrl()}/`,
      },
    });
    if (error) throw error;

    if (data?.user) {
      sendWelcomeEmail(email, fullName);
    }

    return data;
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  /** Magic-link / OTP sign-in via email */
  const signInWithMagicLink = async (email: string) => {
    const { data, error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${getAppUrl()}/` },
    });
    if (error) throw error;
    return data;
  };

  // ── Google OAuth ─────────────────────────────────────────────────────────
  // Google Sign In and Google Sign Up are the SAME call: Supabase signs an
  // existing Google identity in and creates the account for a new one.
  // The Google client ID and secret live ONLY in Supabase → Authentication →
  // Sign In / Providers → Google. They are never in this bundle.
  // Flow: browser → Google → https://<project>.supabase.co/auth/v1/callback
  // (the "Authorized redirect URI" in Google Cloud) → back to this app's origin,
  // where detectSessionInUrl finishes the session. `returnTo` (default: the
  // current page) is restored afterwards, which is how /oauth/consent keeps
  // its authorization_id across the Google round-trip.
  const signInWithGoogle = async (returnTo?: string) => {
    try {
      sessionStorage.setItem(
        POST_AUTH_REDIRECT_KEY,
        safeInternalPath(returnTo ?? `${window.location.pathname}${window.location.search}`),
      );
    } catch {
      /* storage unavailable — user lands on the home page */
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${getAppUrl()}/`,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${getAppUrl()}/reset-password`,
    });
    if (error) throw error;
  };

  const updatePassword = async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (!authState.user) throw new Error('Not authenticated');
    const { data, error } = await supabase
      .from('user_profiles')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', authState.user.id)
      .select()
      .maybeSingle();
    if (error) throw error;
    setAuthState((prev) => ({ ...prev, profile: data as UserProfile }));
    return data;
  };

  const refreshProfile = async () => {
    if (!authState.user) return;
    const profile = await fetchProfile(authState.user.id, authState.user.email ?? '');
    setAuthState((prev) => ({ ...prev, profile }));
  };

  return {
    ...authState,
    signUp, signIn, signInWithMagicLink, signInWithGoogle, signOut,
    resetPassword, updatePassword, updateProfile, refreshProfile,
  };
};