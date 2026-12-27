import { useState } from 'react';
import { Printer, X, AlertCircle } from 'lucide-react';
import type { Compra, ListaTiendaItem, Moneda } from '../../types';
import { ahora, fmtMoney } from '../../utils/format';

interface PdfModalProps {
  open: boolean;
  onClose: () => void;
  compras: Compra[];
  listaTienda: ListaTiendaItem[];
  moneda: Moneda;
}

export function PdfModal({ open, onClose, compras, listaTienda, moneda }: PdfModalProps) {
  const hoy = ahora().fecha;
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [mode, setMode] = useState<'compras' | 'faltantes'>('compras');

  if (!open) return null;

  const filteredCompras = compras.filter(
    (c) => (!desde || c.fecha >= desde) && (!hasta || c.fecha <= hasta)
  );
  const totalCompras = filteredCompras.reduce((a, c) => a + Number(c.total || 0), 0);
  const faltantes = listaTienda.filter((i) => !i.tengo);

  const handlePrint = (selectedMode: 'compras' | 'faltantes') => {
    setMode(selectedMode);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 print-only-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-[22px] border border-[#00c853]/30 bg-[#0d1410] p-5 shadow-2xl print-only-sheet">
        <div className="flex items-center justify-between gap-2 mb-2 no-print">
          <h3 className="text-lg font-black text-white">Reportes PDF e Impresión</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:text-white cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#9eb0a6] mb-3 no-print">
          Elige el rango de fechas para imprimir o guardar en PDF directamente desde tu navegador.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 no-print">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Desde</label>
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Hasta</label>
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4 no-print">
          <button
            type="button"
            onClick={() => handlePrint('compras')}
            className="min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Imprimir / PDF Compras
          </button>
          <button
            type="button"
            onClick={() => handlePrint('faltantes')}
            className="min-h-[44px] rounded-xl border border-red-500/45 bg-red-500/15 text-red-300 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <AlertCircle className="w-4 h-4" />
            PDF de Faltantes
          </button>
        </div>

        {/* Printable preview */}
        <div className="rounded-xl border border-[#1f3328] bg-white text-slate-900 p-4 text-xs">
          {mode === 'compras' ? (
            <>
              <h4 className="text-base font-black text-[#00943d]">Cuidapp — Detalle de Compras</h4>
              <div className="text-slate-600 mb-3">
                Rango: {desde} al {hasta}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-green-100 text-green-900">
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Fecha / Hora</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Producto</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Cat.</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Cant.</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCompras.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="border border-slate-300 px-2 py-3 text-center text-slate-500">
                          Sin compras en este rango de fechas.
                        </td>
                      </tr>
                    ) : (
                      filteredCompras.map((c) => (
                        <tr key={c.id}>
                          <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                            {c.fecha} {c.hora}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 font-semibold">{c.producto}</td>
                          <td className="border border-slate-300 px-2 py-1.5">{c.categoria}</td>
                          <td className="border border-slate-300 px-2 py-1.5 text-right">
                            {c.cantidad} {c.unidad}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 text-right font-bold">
                            {fmtMoney(c.total, moneda)}
                          </td>
                        </tr>
                      ))
                    )}
                    <tr className="bg-slate-100 font-bold">
                      <td colSpan={4} className="border border-slate-300 px-2 py-1.5 text-right">
                        TOTAL COMPRADO
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {fmtMoney(totalCompras, moneda)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <h4 className="text-base font-black text-red-700 mb-2">Lista de Faltantes por Comprar</h4>
              {faltantes.length === 0 ? (
                <p className="text-slate-600">Todo está marcado como comprado.</p>
              ) : (
                <ul className="space-y-1.5">
                  {faltantes.map((i) => (
                    <li key={i.id} className="rounded-lg bg-red-100 text-red-900 font-bold px-3 py-2">
                      {i.nombre}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
