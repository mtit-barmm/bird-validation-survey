// src/components/auth/RequireAuth.tsx
// Route guard. Reads the single auth state from <AuthProvider> (no second
// Supabase subscription). While the session is restored it shows a spinner;
// when signed out it shows an inline sign-in gate with the AuthModal. The app
// has no /login route, so the previous <Navigate to="/login"> always ended on
// the 404 page. Google sign-in started from here returns to this same URL
// (signInWithGoogle remembers it), which keeps /oauth/consent's
// authorization_id across the round-trip.
import { useState } from 'react';
import { useAuthContext } from '@/contexts/AuthContext';
import { AuthModal } from '@/components/auth/AuthModal';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthContext();
  const [modalOpen, setModalOpen] = useState(true);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Loading">
        <div className="w-10 h-10 border-2 border-[#C9A84C] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[60vh] text-[#ecfdf5] flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-bold mb-2">Sign in required</h1>
          <p className="text-[#a3bfb3] text-sm mb-5">Please sign in to continue.</p>
          <button
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#C9A84C] text-[#011a12] font-semibold text-sm hover:bg-[#C9A84C]/90 transition-all"
          >
            Sign in
          </button>
        </div>
        <AuthModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
      </div>
    );
  }

  return <>{children}</>;
}
