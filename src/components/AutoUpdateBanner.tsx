import { RefreshCw, X } from 'lucide-react';
import { useAutoUpdate } from '../hooks/useAutoUpdate';

interface AutoUpdateBannerProps {
  enabled?: boolean;
}

export function AutoUpdateBanner({ enabled = true }: AutoUpdateBannerProps) {
  const { showBanner, isApplying, applyUpdateNow, dismissUpdate } = useAutoUpdate(enabled);

  if (!enabled || !showBanner) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2 rounded-full border border-[#00e676]/55 bg-[#06180d]/95 pl-3.5 pr-1.5 py-1.5 text-xs font-bold text-[#e8f5e9] shadow-2xl backdrop-blur-md max-w-[94vw] no-print"
    >
      <span className="w-2 h-2 rounded-full bg-[#00e676] shrink-0" />
      <span className="truncate">Nueva versión lista</span>
      <button
        type="button"
        onClick={() => void applyUpdateNow()}
        disabled={isApplying}
        className="inline-flex items-center gap-1 rounded-full bg-[#00c853] hover:bg-[#00e676] px-3 py-1 text-[11px] font-extrabold text-[#041008] transition cursor-pointer disabled:opacity-70 shrink-0"
      >
        <RefreshCw className={`w-3 h-3 ${isApplying ? 'animate-spin' : ''}`} />
        {isApplying ? 'Cargando...' : 'Actualizar'}
      </button>
      <button
        type="button"
        onClick={dismissUpdate}
        aria-label="Cerrar aviso de actualización"
        className="p-1 rounded-full text-[#9eb0a6] hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
