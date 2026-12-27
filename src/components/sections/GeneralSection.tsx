import { useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { GastoGeneral, ListaTiendaItem, Moneda, Producto, Urgencia } from '../../types';
import { fmtMoney, infoUrgencia } from '../../utils/format';

interface GeneralSectionProps {
  moneda: Moneda;
  gastosGenerales: GastoGeneral[];
  listaTienda: ListaTiendaItem[];
  productos: Producto[];
  onAddGasto: (input: { detalle: string; urgencia: Urgencia; total: number }) => Promise<void>;
  onDeleteGasto: (id: string) => Promise<void>;
  onAddLista: (nombre: string) => Promise<void>;
  onToggleLista: (id: string, nextTengo: boolean) => Promise<void>;
  onDeleteLista: (id: string) => Promise<void>;
  onCargarCatalogo: () => Promise<void>;
}

export function GeneralSection({
  moneda,
  gastosGenerales,
  listaTienda,
  onAddGasto,
  onDeleteGasto,
  onAddLista,
  onToggleLista,
  onDeleteLista,
  onCargarCatalogo,
}: GeneralSectionProps) {
  const [detalle, setDetalle] = useState('');
  const [monto, setMonto] = useState('');
  const [urgencia, setUrgencia] = useState<Urgencia>('muy_alta');
  const [nuevoItem, setNuevoItem] = useState('');

  const handleAddGasto = async () => {
    const val = Number(monto);
    if (!detalle.trim() || !val || val <= 0) return;
    await onAddGasto({ detalle, urgencia, total: val });
    setDetalle('');
    setMonto('');
  };

  const handleAddLista = async () => {
    if (!nuevoItem.trim()) return;
    await onAddLista(nuevoItem);
    setNuevoItem('');
  };

  const totalesUrg: Record<Urgencia, number> = {
    muy_alta: 0,
    alta: 0,
    baja: 0,
    muy_baja: 0,
  };
  gastosGenerales.forEach((g) => {
    totalesUrg[g.urgencia] = (totalesUrg[g.urgencia] || 0) + Number(g.total || 0);
  });

  const totalVanidad = totalesUrg.muy_baja;
  const totalGeneral = gastosGenerales.reduce((a, g) => a + Number(g.total || 0), 0);

  return (
    <div className="space-y-4">
      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-1">Gastos Generales por Urgencia</h2>
        <p className="text-xs sm:text-sm text-[#9eb0a6] mb-3">
          Clasifica gastos independientes por nivel de prioridad.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">¿Qué compraste o pagaste?</label>
            <input
              type="text"
              maxLength={120}
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              placeholder="Ej: Medicina, luz, ropa..."
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Monto</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0.00"
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Nivel de urgencia</label>
            <select
              value={urgencia}
              onChange={(e) => setUrgencia(e.target.value as Urgencia)}
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            >
              <option value="muy_alta">Muy Alta (Esencial / Salud / Servicios)</option>
              <option value="alta">Alta (Necesario del hogar)</option>
              <option value="baja">Baja (Puede esperar)</option>
              <option value="muy_baja">Muy Baja (Vanidad / Impulso)</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleAddGasto}
              className="w-full min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Anotar gasto
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          {(['muy_alta', 'alta', 'baja', 'muy_baja'] as Urgencia[]).map((u) => {
            const info = infoUrgencia(u);
            return (
              <div key={u} className="rounded-xl border border-[#1f3328] bg-white/[0.02] p-2.5">
                <div className="text-[11px] font-bold text-[#9eb0a6]">{info.label}</div>
                <div className="text-sm font-black mt-0.5" style={{ color: info.color }}>
                  {fmtMoney(totalesUrg[u], moneda)}
                </div>
              </div>
            );
          })}
        </div>

        {totalGeneral > 0 && totalVanidad / totalGeneral >= 0.3 && (
          <div className="mb-3 rounded-xl border border-red-900 bg-red-500/15 px-3 py-2 text-xs sm:text-sm font-bold text-red-300">
            Alerta: el {((totalVanidad / totalGeneral) * 100).toFixed(0)}% de tus gastos generales son de muy baja urgencia.
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[#1f3328]">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#00c853]/15 text-[#00e676] text-xs uppercase">
                <th className="px-3 py-2 text-left font-extrabold">Gasto</th>
                <th className="px-3 py-2 text-left font-extrabold">Urgencia</th>
                <th className="px-3 py-2 text-left font-extrabold">Total</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {gastosGenerales.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-[#9eb0a6]">
                    Sin gastos generales.
                  </td>
                </tr>
              ) : (
                gastosGenerales.map((g) => {
                  const info = infoUrgencia(g.urgencia);
                  return (
                    <tr key={g.id} className="border-t border-[#1b2a21]">
                      <td className="px-3 py-2.5 font-bold text-white">{g.detalle}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-extrabold ${info.className}`}>
                          {info.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-bold text-white">{fmtMoney(g.total, moneda)}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteGasto(g.id)}
                          className="p-2 rounded-lg border border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25 cursor-pointer"
                          aria-label="Eliminar gasto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-3">Lista para la Tienda (Tengo / Me falta)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Agregar producto</label>
            <input
              type="text"
              maxLength={100}
              value={nuevoItem}
              onChange={(e) => setNuevoItem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddLista();
              }}
              placeholder="Ej: Arroz, Aceite, Jabón..."
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleAddLista}
              className="flex-1 min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Agregar
            </button>
            <button
              type="button"
              onClick={onCargarCatalogo}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#1f3328] bg-white/5 text-white font-bold text-sm flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Catálogo
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {listaTienda.length === 0 ? (
            <p className="text-sm text-[#9eb0a6]">Tu lista está vacía.</p>
          ) : (
            listaTienda.map((i) => (
              <div
                key={i.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm ${
                  i.tengo ? 'bg-[#052e16] border-green-600' : 'bg-[#3b0a0a] border-red-600'
                }`}
              >
                <span className="font-semibold text-white truncate">
                  <strong className={i.tengo ? 'text-green-300' : 'text-red-300'}>
                    {i.tengo ? 'TENGO:' : 'ME FALTA:'}
                  </strong>{' '}
                  {i.nombre}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleLista(i.id, !i.tengo)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-white/20 bg-white/10 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                  >
                    {i.tengo ? 'Falta' : 'Tengo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLista(i.id)}
                    className="min-h-[34px] px-2 rounded-lg border border-red-400/40 bg-red-500/20 text-red-200 hover:bg-red-500/30 cursor-pointer"
                    aria-label="Eliminar artículo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
