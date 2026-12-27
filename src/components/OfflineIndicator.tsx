import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

interface OfflineIndicatorProps {
  manualOffline?: boolean;
  pendingCount?: number;
  syncing?: boolean;
}

export function OfflineIndicator({
  manualOffline = false,
  pendingCount = 0,
  syncing = false,
}: OfflineIndicatorProps) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const offline = manualOffline || !isOnline;

  if (syncing) {
    return (
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full border border-[#00c853]/60 bg-[#07190e]/95 px-4 py-1.5 text-xs font-extrabold text-[#00e676] shadow-xl inline-flex items-center gap-1.5 no-print">
        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        Sincronizando {pendingCount > 0 ? `${pendingCount} registro(s)` : 'datos'}...
      </div>
    );
  }

  if (!offline) return null;

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full border border-amber-500/50 bg-amber-950/95 px-4 py-1.5 text-xs font-extrabold text-amber-200 shadow-xl inline-flex items-center gap-1.5 no-print whitespace-nowrap">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {manualOffline ? 'Modo sin internet activo' : 'Sin conexión — modo local activo'}
        {pendingCount > 0 ? ` · ${pendingCount} por subir` : ''}
      </span>
    </div>
  );
}
