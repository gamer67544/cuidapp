import { ShieldCheck, LogOut, RefreshCw } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  loading: boolean;
  expiredMessage: string | null;
  authError: string | null;
  signedInEmail: string | null;
  onGoogleSignIn: () => void;
  onRetry?: () => void;
  onSignOut: () => void;
}

export function AuthScreen({
  loading,
  expiredMessage,
  authError,
  signedInEmail,
  onGoogleSignIn,
  onRetry,
  onSignOut,
}: AuthScreenProps) {
  return (
    <section
      aria-label="Inicio de sesión"
      className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[radial-gradient(circle_at_top_center,#0c2215_0%,#050806_60%,#000000_100%)]"
    >
      <div className="w-full max-w-[400px] rounded-[26px] border border-[#00c853]/30 bg-[#0d1410]/95 p-7 shadow-[0_24px_60px_rgba(0,0,0,0.72)] backdrop-blur-md">
        <div className="cuidapp-logo-gradient text-[2.7rem] font-black tracking-tight text-center leading-none mb-2 select-none">
          Cuidapp
        </div>
        <p className="text-center text-sm text-[#9eb0a6] mb-6">
          Inicia sesión con tu cuenta de Google para sincronizar tu presupuesto y compras en la nube.
        </p>

        {expiredMessage && (
          <div className="mb-4 rounded-xl border border-red-900 bg-red-500/15 px-3.5 py-2.5 text-sm font-bold text-red-300">
            {expiredMessage}
            {signedInEmail && (
              <div className="mt-1 text-xs font-medium text-red-200/80">Cuenta: {signedInEmail}</div>
            )}
          </div>
        )}

        {authError && (
          <div className="mb-4 rounded-xl border border-red-900 bg-red-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-red-300 break-words">
            {authError}
            {signedInEmail && (
              <div className="mt-1 text-xs font-medium text-red-200/80">Cuenta: {signedInEmail}</div>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          {!expiredMessage && !signedInEmail && (
            <button
              type="button"
              disabled={loading}
              onClick={onGoogleSignIn}
              className="w-full min-h-[52px] rounded-2xl border border-white/20 bg-gradient-to-br from-[#00c853] to-[#00a144] text-white font-extrabold text-sm uppercase tracking-wider shadow-[0_8px_20px_rgba(0,200,83,0.25)] flex items-center justify-center gap-2.5 hover:brightness-105 active:scale-[0.98] disabled:opacity-60 transition cursor-pointer"
            >
              <ShieldCheck className="w-5 h-5" />
              {loading ? 'Conectando...' : 'Continuar con Google'}
            </button>
          )}

          {signedInEmail && onRetry && !expiredMessage && (
            <button
              type="button"
              disabled={loading}
              onClick={onRetry}
              className="w-full min-h-[50px] rounded-2xl border border-white/20 bg-gradient-to-br from-[#00c853] to-[#00a144] text-white font-extrabold text-sm uppercase tracking-wider shadow-[0_8px_20px_rgba(0,200,83,0.25)] flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-60 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Conectando...' : 'Reintentar conexión'}
            </button>
          )}

          {(expiredMessage || signedInEmail) && (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[48px] rounded-2xl border border-white/15 bg-white/5 text-white font-extrabold text-sm uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-white/10 active:scale-[0.98] transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Cerrar sesión / Cambiar cuenta
            </button>
          )}

          <PWAInstallButton variant="full" />
        </div>

        <p className="mt-5 text-center text-xs text-[#9eb0a6]/80">
          Tus datos quedan protegidos con Firebase Authentication y Firestore.
        </p>
      </div>
    </section>
  );
}
