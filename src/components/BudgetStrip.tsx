import type { Compra, UserProfile } from '../types';
import { fmtMoney } from '../utils/format';

interface BudgetStripProps {
  profile: UserProfile;
  compras: Compra[];
  onSelectSemana: (idx: number) => void;
}


export function BudgetStrip({ profile, compras, onSelectSemana }: BudgetStripProps) {
  const idx = Math.min(3, Math.max(0, Number(profile.semanaActiva) || 0));
  const pSem = Number((profile.semanas || [0, 0, 0, 0])[idx] || 0);
  const pTot = pSem > 0 ? pSem : Number(profile.presupuesto || 0);
  const gastado = compras.reduce((acc, c) => acc + Number(c.total || 0), 0);
  const hormiga = compras
    .filter((c) => c.categoria === 'hormiga')
    .reduce((acc, c) => acc + Number(c.total || 0), 0);
  const disp = pTot - gastado;
  const pct = pTot > 0 ? (gastado / pTot) * 100 : 0;

  const barColor =
    pTot <= 0
      ? '#22c55e'
      : pct >= 100
      ? '#ef4444'
      : pct >= (profile.alertaPct || 80)
      ? '#f59e0b'
      : '#22c55e';

  const alertClass =
    pTot <= 0
      ? 'bg-green-500/15 text-green-400 border border-green-900'
      : pct >= 100
      ? 'bg-red-500/15 text-red-300 border border-red-900'
      : pct >= (profile.alertaPct || 80)
      ? 'bg-amber-500/15 text-amber-300 border border-amber-800'
      : 'bg-green-500/15 text-green-400 border border-green-900';

  return (
    <section
      aria-label="Resumen de presupuesto"
      className="rounded-[22px] border border-[#00c853]/30 bg-gradient-to-br from-[#0b1f13] to-[#0a120e] p-4 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => onSelectSemana(i)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                i === idx
                  ? 'bg-[#00c853] text-white border-[#00c853]'
                  : 'bg-white/5 text-[#f8fafc] border-[#1f3328] hover:bg-white/10'
              }`}
            >
              Sem {i + 1}
            </button>
          ))}
        </div>
        <span className="text-xs font-extrabold text-[#00e676]">Semana {idx + 1}</span>
      </div>

      <div className="grid grid-cols-3 gap-2.5 mb-3">
        <div className="rounded-2xl border border-green-500/20 bg-white/[0.03] p-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">Te queda</div>
          <div className={`text-lg sm:text-xl font-black mt-0.5 truncate ${disp < 0 ? 'text-red-300' : 'text-white'}`}>
            {fmtMoney(disp, profile.moneda)}
          </div>
        </div>
        <div className="rounded-2xl border border-green-500/20 bg-white/[0.03] p-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">Gastado</div>
          <div className="text-lg sm:text-xl font-black text-white mt-0.5 truncate">
            {fmtMoney(gastado, profile.moneda)}
          </div>
        </div>
        <div className="rounded-2xl border border-green-500/20 bg-white/[0.03] p-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">Hormiga</div>
          <div className="text-lg sm:text-xl font-black text-amber-300 mt-0.5 truncate">
            {fmtMoney(hormiga, profile.moneda)}
          </div>
        </div>
      </div>

      <div className="w-full h-3 rounded-full bg-[#1a241f] border border-[#1f3328] overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: barColor }}
        />
      </div>

      <div className={`mt-2.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold ${alertClass}`}>
        {pTot <= 0
          ? 'Configura tu presupuesto en Mi Presupuesto.'
          : `Uso del presupuesto: ${pct.toFixed(0)}% · Disponible: ${fmtMoney(disp, profile.moneda)}`}
      </div>
    </section>
  );
}
