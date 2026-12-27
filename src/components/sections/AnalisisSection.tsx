import type { Compra, GastoGeneral, Producto, UserProfile } from '../../types';
import { ahora, fmtMoney } from '../../utils/format';

interface AnalisisSectionProps {
  profile: UserProfile;
  productos: Producto[];
  compras: Compra[];
  gastosGenerales: GastoGeneral[];
}

export function AnalisisSection({
  profile,
  productos,
  compras,
  gastosGenerales,
}: AnalisisSectionProps) {
  const hoy = ahora().fecha;
  const comprasHoy = compras.filter((c) => c.fecha === hoy);
  const gastadoHoy = comprasHoy.reduce((a, c) => a + Number(c.total || 0), 0);
  const visitasHoy = new Set(
    comprasHoy.map((c) => String(c.tiendaNombre || c.producto || 'Visita').toLowerCase())
  ).size;
  const presupuesto = Number(profile.presupuesto || 0);
  const ahorroEstHoy = Math.max(0, presupuesto / 30 - gastadoHoy);

  const semanas = profile.semanas || [0, 0, 0, 0];
  const totalGastado = compras.reduce((a, c) => a + Number(c.total || 0), 0);

  const totalComida = compras
    .filter((c) => c.categoria === 'comida')
    .reduce((a, c) => a + Number(c.total || 0), 0);
  const totalGeneral = gastosGenerales.reduce((a, g) => a + Number(g.total || 0), 0);

  // Donut wheel data
  const conteo: Record<string, number> = {};
  compras.forEach((c) => {
    const k = c.producto || 'Otros';
    conteo[k] = (conteo[k] || 0) + 1;
  });
  const top = Object.entries(conteo)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const r = 64;
  const circ = 2 * Math.PI * r;
  const colors = ['#00e676', '#10b981', '#f59e0b', '#38bdf8'];
  const sumTop = top.reduce((a, b) => a + b[1], 0);
  let offset = 0;

  return (
    <div className="space-y-4">
      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-1">Resumen Diario y Mensual</h2>
        <p className="text-xs sm:text-sm text-[#9eb0a6] mb-4">
          Seguimiento automático de hoy y de las 4 semanas del mes.
        </p>
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-green-500/20 bg-white/[0.03] p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">Gastado hoy</div>
            <div className="text-lg sm:text-xl font-black text-white mt-0.5 truncate">
              {fmtMoney(gastadoHoy, profile.moneda)}
            </div>
          </div>
          <div className="rounded-2xl border border-green-500/20 bg-white/[0.03] p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">Ahorro est.</div>
            <div className="text-lg sm:text-xl font-black text-[#00e676] mt-0.5 truncate">
              {fmtMoney(ahorroEstHoy, profile.moneda)}
            </div>
          </div>
          <div className="rounded-2xl border border-green-500/20 bg-white/[0.03] p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">Visitas hoy</div>
            <div className="text-lg sm:text-xl font-black text-white mt-0.5">{visitasHoy}</div>
          </div>
        </div>
      </div>

      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-3">Rueda de Productos y Más Comprados</h2>
        <div className="flex flex-col items-center gap-3">
          <svg viewBox="0 0 180 180" width="170" height="170">
            {top.length === 0 ? (
              <circle cx="90" cy="90" r={r} fill="none" stroke="#1f3328" strokeWidth="24" />
            ) : (
              top.map(([nombre, qty], idx) => {
                const dash = (qty / sumTop) * circ;
                const currentOffset = offset;
                offset += dash;
                return (
                  <circle
                    key={nombre}
                    cx="90"
                    cy="90"
                    r={r}
                    fill="none"
                    stroke={colors[idx]}
                    strokeWidth="24"
                    strokeDasharray={`${dash} ${circ}`}
                    strokeDashoffset={-currentOffset}
                    transform="rotate(-90 90 90)"
                  />
                );
              })
            )}
          </svg>
          <div className="text-sm font-extrabold text-white">
            {productos.length} productos · {top.length ? 'Top más comprados' : 'Sin compras aún'}
          </div>
          {top.length > 0 && (
            <div className="w-full grid gap-2">
              {top.map(([nombre, qty], idx) => (
                <div
                  key={nombre}
                  className="flex items-center justify-between rounded-xl border border-[#1f3328] bg-white/[0.02] px-3 py-2 text-sm"
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: colors[idx] }}
                    />
                    {nombre}
                  </span>
                  <strong className="text-white">{qty}x</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-3">Resumen de las 4 Semanas</h2>
        <div className="overflow-x-auto rounded-xl border border-[#1f3328]">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#00c853]/15 text-[#00e676] text-xs uppercase">
                <th className="px-3 py-2.5 text-left font-extrabold">Semana</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Presupuesto</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Gastado</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Restante</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3].map((i) => {
                const ps = Number(semanas[i] || 0);
                const gs = i === Number(profile.semanaActiva) ? totalGastado : 0;
                const rest = ps - gs;
                return (
                  <tr key={i} className="border-t border-[#1b2a21] hover:bg-white/[0.03]">
                    <td className="px-3 py-2.5 font-bold text-white">Semana {i + 1}</td>
                    <td className="px-3 py-2.5 text-slate-200">{fmtMoney(ps, profile.moneda)}</td>
                    <td className="px-3 py-2.5 text-slate-200">{fmtMoney(gs, profile.moneda)}</td>
                    <td className={`px-3 py-2.5 font-bold ${rest < 0 ? 'text-red-300' : 'text-green-400'}`}>
                      {fmtMoney(rest, profile.moneda)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-3">Comida vs. Gastos Generales</h2>
        <div className="grid gap-2">
          <div className="flex items-center justify-between rounded-xl border border-[#1f3328] bg-white/[0.02] px-3.5 py-2.5 text-sm">
            <span>Comida</span>
            <strong className="text-[#00e676]">{fmtMoney(totalComida, profile.moneda)}</strong>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-[#1f3328] bg-white/[0.02] px-3.5 py-2.5 text-sm">
            <span>Gastos Generales</span>
            <strong className="text-white">{fmtMoney(totalGeneral, profile.moneda)}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
