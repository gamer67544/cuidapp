import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'full' | 'compact';
  className?: string;
}

export function PWAInstallButton({ variant = 'full', className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide automatically when already running as an installed standalone app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const label =
    variant === 'compact'
      ? 'Instalar'
      : isInstallable
      ? 'Instalar app en Android'
      : isIOS
      ? 'Instalar en iPhone / iPad'
      : isAndroid
      ? 'Instalar en Android'
      : 'Instalar app';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          variant === 'compact'
            ? `min-h-[36px] px-2.5 rounded-xl border border-[#00c853]/45 bg-[#00c853]/15 text-[#00e676] text-xs font-extrabold inline-flex items-center gap-1 hover:bg-[#00c853]/25 cursor-pointer ${className}`
            : `w-full min-h-[46px] rounded-2xl border border-[#00c853]/45 bg-[#00c853]/15 text-[#00e676] font-extrabold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-[#00c853]/25 active:scale-[0.98] transition cursor-pointer ${className}`
        }
        title="Instalar Cuidapp en tu teléfono"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={variant === 'compact' ? 'hidden sm:inline' : ''}>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-sm rounded-[24px] border border-[#00c853]/35 bg-[#0d1410] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-[#00e676] font-black text-base">
                <Smartphone className="w-5 h-5" />
                Instalar Cuidapp Ahorro
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg border border-[#1f3328] text-[#9eb0a6] hover:text-white cursor-pointer"
                aria-label="Cerrar guía"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs sm:text-sm text-slate-200 list-decimal list-inside">
                <li>
                  Abre este enlace en <strong>Safari</strong>.
                </li>
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior.
                </li>
                <li>
                  Selecciona <strong>Añadir a pantalla de inicio</strong> y confirma.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs sm:text-sm text-slate-200 list-decimal list-inside">
                <li>
                  Abre este mismo enlace en <strong>Google Chrome</strong> en tu Android.
                </li>
                <li>
                  Toca el menú <strong>⋮</strong> (arriba a la derecha).
                </li>
                <li>
                  Toca <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.
                </li>
                <li>
                  Confirma <strong>Instalar</strong> y aparecerá Cuidapp con su ícono como una app real.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full min-h-[42px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-extrabold text-sm cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
