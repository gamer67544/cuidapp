import { LogOut } from 'lucide-react';
import type { PlanTier, SectionId } from '../types';
import { PLAN_TIERS } from '../utils/plans';
import { PWAInstallButton } from './PWAInstallButton';

interface SplashMenuProps {
  visible: boolean;
  isAdmin: boolean;
  userName: string;
  planTier?: PlanTier;
  onEnter: (section: SectionId, focusCompra?: boolean) => void;
  onNotfall: () => void;
  onSignOut: () => void;
}

export function SplashMenu({
  visible,
  isAdmin,
  userName,
  planTier = 'pro',
  onEnter,
  onNotfall,
  onSignOut,
}: SplashMenuProps) {
  if (!visible) return null;

  const tierMeta = PLAN_TIERS[planTier];
  const btnClass =
    'w-full min-h-[50px] rounded-2xl border border-white/15 bg-gradient-to-br from-[#00c853] to-[#00a144] text-white font-extrabold text-sm sm:text-base tracking-wide uppercase shadow-[0_8px_20px_rgba(0,200,83,0.25)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer';

  return (
    <section
      aria-label="Menú principal Cuidapp"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 overflow-y-auto bg-[radial-gradient(circle_at_top_center,#0c2215_0%,#050806_60%,#000000_100%)]"
    >
      <div className="w-full max-w-[390px] my-auto flex flex-col items-center gap-2.5 rounded-[28px] border border-[#00c853]/30 bg-[#0d1410]/90 px-5 py-7 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <div className="cuidapp-logo-gradient text-[3rem] font-black tracking-tight leading-none mb-0.5 select-none">
          Cuidapp
        </div>
        <div className="flex items-center gap-2 mb-2">
          <p className="text-xs font-semibold text-[#9eb0a6]">Hola, {userName}</p>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
              isAdmin ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40' : tierMeta.badgeClass
            }`}
          >
            {isAdmin ? 'Admin' : tierMeta.name}
          </span>
        </div>

        <button type="button" className={btnClass} onClick={() => onEnter('compras', true)}>
          Iniciar Compra
        </button>
        <button type="button" className={btnClass} onClick={() => onEnter('general')}>
          Gastos Generales
        </button>
        <button type="button" className={btnClass} onClick={() => onEnter('comparar')}>
          Productos
        </button>
        <button type="button" className={btnClass} onClick={() => onEnter('analisis')}>
          Resumen Financiero
        </button>
        <button type="button" className={btnClass} onClick={() => onEnter('presupuesto')}>
          Mi Presupuesto
        </button>
        <button type="button" className={btnClass} onClick={() => onEnter('comidas')}>
          Orven IA
        </button>
        <button type="button" className={btnClass} onClick={() => onEnter('servicios')}>
          Mapa GPS y Servicios
        </button>
        {isAdmin && (
          <button
            type="button"
            className="w-full min-h-[50px] rounded-2xl border border-amber-300/35 bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-extrabold text-sm sm:text-base tracking-wide uppercase shadow-[0_8px_20px_rgba(16,185,129,0.28)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
            onClick={() => onEnter('admin')}
          >
            Administrador
          </button>
        )}
        <button
          type="button"
          className="w-full min-h-[50px] rounded-2xl border border-emerald-300/35 bg-gradient-to-br from-[#00c853] to-[#009624] text-white font-extrabold text-sm sm:text-base tracking-wide uppercase shadow-[0_8px_20px_rgba(0,200,83,0.28)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer"
          onClick={onNotfall}
        >
          NOTFALL
        </button>
        <PWAInstallButton variant="full" />
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[44px] mt-1 rounded-xl border border-[#1f3328] bg-white/5 text-[#f8fafc] font-bold text-sm flex items-center justify-center gap-2 hover:bg-white/10 active:scale-[0.98] transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Cerrar sesión
        </button>
      </div>
    </section>
  );
}
