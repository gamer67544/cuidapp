import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Moneda, Producto } from '../../types';
import { fmtMoney } from '../../utils/format';

interface CompararSectionProps {
  moneda: Moneda;
  productos: Producto[];
  onOpenNewProducto: () => void;
  onDeleteProducto: (id: string) => Promise<void>;
}

export function CompararSection({
  moneda,
  productos,
  onOpenNewProducto,
  onDeleteProducto,
}: CompararSectionProps) {
  const [idxA, setIdxA] = useState(0);
  const [idxB, setIdxB] = useState(1);
  const [filtro, setFiltro] = useState('');

  const prodA = productos[Math.min(idxA, Math.max(0, productos.length - 1))];
  const prodB = productos[Math.min(idxB, Math.max(0, productos.length - 1))];

  const low = filtro.trim().toLowerCase();
  const list = productos.filter(
    (p) => !low || p.codigo.toLowerCase().includes(low) || p.nombre.toLowerCase().includes(low)
  );

  return (
    <div className="space-y-4">
      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-3">Comparador Lado a Lado</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Producto A</label>
            <select
              value={idxA}
              onChange={(e) => setIdxA(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            >
              {productos.map((p, i) => (
                <option key={p.id} value={i}>
                  {p.nombre} ({fmtMoney(p.precio, moneda)}/{p.unidad})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Producto B</label>
            <select
              value={idxB}
              onChange={(e) => setIdxB(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            >
              {productos.map((p, i) => (
                <option key={p.id} value={i}>
                  {p.nombre} ({fmtMoney(p.precio, moneda)}/{p.unidad})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-[#00c853] bg-[#08120c] p-3.5 text-sm text-slate-100">
          {prodA && prodB ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{prodA.nombre}:</strong> {fmtMoney(prodA.precio, moneda)}/{prodA.unidad} vs{' '}
                <strong>{prodB.nombre}:</strong> {fmtMoney(prodB.precio, moneda)}/{prodB.unidad}
              </span>
              {prodA.precio !== prodB.precio && (
                <span className="text-xs font-extrabold text-[#00e676]">
                  Más económico: {prodA.precio < prodB.precio ? prodA.nombre : prodB.nombre}
                </span>
              )}
            </div>
          ) : (
            'Agrega al menos dos productos para comparar.'
          )}
        </div>
      </div>

      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-3">Catálogo de Productos</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <input
            type="text"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            placeholder="Filtrar por código o nombre..."
            className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
          />
          <button
            type="button"
            onClick={onOpenNewProducto}
            className="min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo producto
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#1f3328]">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#00c853]/15 text-[#00e676] text-xs uppercase">
                <th className="px-3 py-2.5 text-left font-extrabold">Código</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Producto</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Precio</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {list.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-center text-[#9eb0a6]">
                    No se encontraron productos.
                  </td>
                </tr>
              ) : (
                list.map((p) => (
                  <tr key={p.id} className="border-t border-[#1b2a21]">
                    <td className="px-3 py-2.5 font-extrabold text-white">{p.codigo}</td>
                    <td className="px-3 py-2.5 text-slate-200">{p.nombre}</td>
                    <td className="px-3 py-2.5 text-slate-100">
                      <strong>{fmtMoney(p.precio, moneda)}</strong> / {p.unidad}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteProducto(p.id)}
                        className="p-2 rounded-lg border border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25 cursor-pointer"
                        aria-label="Eliminar producto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
