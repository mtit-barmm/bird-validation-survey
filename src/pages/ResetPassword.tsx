// src/pages/ResetPassword.tsx
// Target of the password-recovery email link (https://<app>/reset-password).
// supabase-js turns the link into a temporary recovery session and fires
// PASSWORD_RECOVERY; the user then chooses a new password here.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuthContext as useAuth } from '@/contexts/AuthContext';

const MIN_LENGTH = 8;

export default function ResetPassword() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        if (active) setReady(true);
      }
    });
    // The recovery event may already have fired before this page mounted.
    supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) setReady(true);
    });
    const t = setTimeout(() => {
      if (active) setExpired(true);
    }, 6000);
    return () => {
      active = false;
      clearTimeout(t);
      subscription.unsubscribe();
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < MIN_LENGTH) return setError(`Password must be at least ${MIN_LENGTH} characters.`);
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      await updatePassword(password);
      setDone(true);
      setTimeout(() => navigate('/', { replace: true }), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-[#ecfdf5] placeholder-white/30 focus:outline-none focus:border-[#C9A84C]';

  return (
    <div className="min-h-screen bg-[#011a12] text-[#ecfdf5] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#C9A84C]/20 bg-gradient-to-b from-[#022c22] to-[#011a12] p-8 shadow-2xl">
        <h1 className="text-2xl font-bold mb-2 text-center">Set a new password</h1>

        {done ? (
          <p className="text-center text-green-300 text-sm mt-4" role="status">
            Password updated. Redirecting…
          </p>
        ) : ready ? (
          <form onSubmit={submit} className="space-y-4 mt-6">
            {error && (
              <div role="alert" className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-red-300 text-sm">
                {error}
              </div>
            )}
            <input
              type="password"
              className={inputCls}
              placeholder="New password"
              autoComplete="new-password"
              minLength={MIN_LENGTH}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <input
              type="password"
              className={inputCls}
              placeholder="Confirm new password"
              autoComplete="new-password"
              minLength={MIN_LENGTH}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-2.5 rounded-lg bg-[#C9A84C] text-[#011a12] font-semibold text-sm hover:bg-[#C9A84C]/90 disabled:opacity-50 transition-all"
            >
              {busy ? 'Updating…' : 'Update password'}
            </button>
          </form>
        ) : expired ? (
          <div className="text-center mt-4">
            <p className="text-[#a3bfb3] text-sm mb-5">
              This recovery link is invalid or has expired. Request a new one from the sign-in dialog (“Forgot password?”).
            </p>
            <a
              href="/"
              className="inline-block px-4 py-2 rounded-lg bg-[#C9A84C] text-[#011a12] font-semibold text-sm hover:bg-[#C9A84C]/90 transition-all"
            >
              Back to BIRD
            </a>
          </div>
        ) : (
          <div className="text-center mt-6" role="status">
            <div className="w-8 h-8 mx-auto border-2 border-[#C9A84C] border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}
