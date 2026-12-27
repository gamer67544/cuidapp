import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Printer, ShoppingBag, Trash2, Check, Zap } from 'lucide-react';
import type { CarritoItem, Categoria, Compra, Moneda, Producto, Unidad } from '../../types';
import { ahora, buildWhatsAppHref, convertirUnidad, fmtMoney } from '../../utils/format';

interface ComprasSectionProps {
  moneda: Moneda;
  productos: Producto[];
  compras: Compra[];
  carrito: CarritoItem[];
  focusTrigger: number;
  onAddCarrito: (input: {
    producto: string;
    categoria: Categoria;
    cantidad: number;
    unidad: Unidad;
    precioUnitario: number;
    total: number;
    tiendaNombre: string;
    tiendaTel: string;
  }) => Promise<void>;
  onDeleteCarrito: (id: string) => Promise<void>;
  onVaciarCarrito: () => Promise<void>;
  onFinalizarCarrito: (fecha: string, hora: string) => Promise<void>;
  onAddCompra: (input: {
    fecha: string;
    hora: string;
    producto: string;
    categoria: Categoria;
    cantidad: number;
    unidad: Unidad;
    precioUnitario: number;
    total: number;
    tiendaNombre: string;
    tiendaTel: string;
  }) => Promise<void>;
  onDeleteCompra: (id: string) => Promise<void>;
  onOpenPdf: () => void;
}

export function ComprasSection({
  moneda,
  productos,
  compras,
  carrito,
  focusTrigger,
  onAddCarrito,
  onDeleteCarrito,
  onVaciarCarrito,
  onFinalizarCarrito,
  onAddCompra,
  onDeleteCompra,
  onOpenPdf,
}: ComprasSectionProps) {
  const buscarRef = useRef<HTMLInputElement>(null);
  const fhInit = ahora();

  const [buscar, setBuscar] = useState('');
  const [categoria, setCategoria] = useState<Categoria>('comida');
  const [tiendaNombre, setTiendaNombre] = useState('');
  const [tiendaTel, setTiendaTel] = useState('');
  const [precioRef, setPrecioRef] = useState('0');
  const [unidadBase, setUnidadBase] = useState<Unidad>('kg');
  const [cantidad, setCantidad] = useState('1');
  const [unidadCarry, setUnidadCarry] = useState<Unidad>('kg');
  const [fecha, setFecha] = useState(fhInit.fecha);
  const [hora, setHora] = useState(fhInit.hora);

  const [hormigaNombre, setHormigaNombre] = useState('');
  const [hormigaMonto, setHormigaMonto] = useState('');

  useEffect(() => {
    if (focusTrigger > 0) {
      setTimeout(() => buscarRef.current?.focus(), 120);
    }
  }, [focusTrigger]);

  const handleBuscarChange = (val: string) => {
    setBuscar(val);
    const low = val.trim().toLowerCase();
    const match = productos.find(
      (p) => low.startsWith(p.codigo.toLowerCase()) || p.nombre.toLowerCase() === low
    );
    if (match) {
      setPrecioRef(String(match.precio));
      setUnidadBase(match.unidad);
      setUnidadCarry(match.unidad);
      setCategoria(match.categoria);
    }
  };

  const pRefNum = Number(precioRef || 0);
  const cantNum = Number(cantidad || 0);
  const eq = convertirUnidad(cantNum, unidadCarry, unidadBase);
  const totalCalc = Number(Math.max(0, pRefNum * eq).toFixed(2));
  const totalCarrito = carrito.reduce((a, b) => a + Number(b.total || 0), 0);

  const handleAddCarrito = async () => {
    if (totalCalc <= 0) return;
    await onAddCarrito({
      producto: buscar.trim() || 'Producto',
      categoria,
      cantidad: cantNum > 0 ? cantNum : 1,
      unidad: unidadCarry,
      precioUnitario: pRefNum,
      total: totalCalc,
      tiendaNombre: tiendaNombre.trim(),
      tiendaTel: tiendaTel.trim(),
    });
  };

  const handleAddCompra = async () => {
    if (totalCalc <= 0) return;
    await onAddCompra({
      fecha,
      hora,
      producto: buscar.trim() || 'Compra',
      categoria,
      cantidad: cantNum > 0 ? cantNum : 1,
      unidad: unidadCarry,
      precioUnitario: pRefNum,
      total: totalCalc,
      tiendaNombre: tiendaNombre.trim(),
      tiendaTel: tiendaTel.trim(),
    });
    setBuscar('');
  };

  const handleHormiga = async () => {
    const m = Number(hormigaMonto);
    if (!hormigaNombre.trim() || !m || m <= 0) return;
    const fh = ahora();
    await onAddCompra({
      fecha: fh.fecha,
      hora: fh.hora,
      producto: hormigaNombre.trim(),
      categoria: 'hormiga',
      cantidad: 1,
      unidad: 'und',
      precioUnitario: m,
      total: m,
      tiendaNombre: '',
      tiendaTel: '',
    });
    setHormigaNombre('');
    setHormigaMonto('');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[18px] bg-gradient-to-br from-[#0e4e30] to-[#065f46] px-4 py-3.5 text-white flex flex-wrap items-center justify-between gap-2 shadow-lg">
        <div>
          <div className="text-[11px] font-bold uppercase opacity-85">Carrito en vivo</div>
          <div className="text-lg font-black">
            {carrito.length} artículo(s) · {fmtMoney(totalCarrito, moneda)}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={carrito.length === 0}
            onClick={() => onFinalizarCarrito(fecha, hora)}
            className="min-h-[38px] px-3.5 rounded-xl bg-white text-[#0e4e30] font-extrabold text-xs sm:text-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Cobrar
          </button>
          <button
            type="button"
            disabled={carrito.length === 0}
            onClick={onVaciarCarrito}
            className="min-h-[38px] px-3 rounded-xl border border-white/45 text-white font-bold text-xs sm:text-sm disabled:opacity-50 cursor-pointer"
          >
            Vaciar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
          <h2 className="text-lg font-extrabold text-white mb-3">Calculadora de Compra</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Buscar producto o código</label>
              <input
                ref={buscarRef}
                type="text"
                list="cuidapp-productos-dl"
                maxLength={120}
                value={buscar}
                onChange={(e) => handleBuscarChange(e.target.value)}
                placeholder="Ej: ARR-01 o Arroz"
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
              <datalist id="cuidapp-productos-dl">
                {productos.map((p) => (
                  <option key={p.id} value={`${p.codigo} · ${p.nombre}`} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Categoría</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as Categoria)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              >
                <option value="comida">Comida</option>
                <option value="hogar">Básico / Hogar</option>
                <option value="hormiga">Gasto Hormiga</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Tienda / Proveedor (opcional)</label>
              <input
                type="text"
                maxLength={100}
                value={tiendaNombre}
                onChange={(e) => setTiendaNombre(e.target.value)}
                placeholder="Ej: Supermercado"
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">WhatsApp tienda (opcional)</label>
              <input
                type="tel"
                maxLength={25}
                value={tiendaTel}
                onChange={(e) => setTiendaTel(e.target.value)}
                placeholder="593991234567"
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Precio base</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={precioRef}
                onChange={(e) => setPrecioRef(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Unidad base</label>
              <select
                value={unidadBase}
                onChange={(e) => setUnidadBase(e.target.value as Unidad)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              >
                <option value="kg">kg</option>
                <option value="lb">lb</option>
                <option value="g">g</option>
                <option value="lt">lt</option>
                <option value="ml">ml</option>
                <option value="und">und</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Cantidad</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Unidad a llevar</label>
              <select
                value={unidadCarry}
                onChange={(e) => setUnidadCarry(e.target.value as Unidad)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              >
                <option value="kg">kg</option>
                <option value="lb">lb</option>
                <option value="g">g</option>
                <option value="lt">lt</option>
                <option value="ml">ml</option>
                <option value="und">und</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Día</label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Hora</label>
              <input
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#00c853] bg-[#08120c] p-3.5 mb-3">
            <div className="text-xs font-bold text-[#00e676]">
              Equivalencia: {eq.toFixed(2)} {unidadBase}
            </div>
            <div className="text-2xl font-black text-[#00e676]">{fmtMoney(totalCalc, moneda)}</div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleAddCarrito}
              className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              Al carrito
            </button>
            <button
              type="button"
              onClick={handleAddCompra}
              className="flex-1 min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Anotar ya
            </button>
          </div>
        </div>

        <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
          <h2 className="text-lg font-extrabold text-white mb-3 flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" />
            Gasto Hormiga Rápido
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">¿Qué fue?</label>
              <input
                type="text"
                maxLength={120}
                value={hormigaNombre}
                onChange={(e) => setHormigaNombre(e.target.value)}
                placeholder="Ej: Café y pan"
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">¿Cuánto?</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={hormigaMonto}
                onChange={(e) => setHormigaMonto(e.target.value)}
                placeholder="1.50"
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleHormiga}
            className="w-full min-h-[44px] rounded-xl border border-red-500/45 bg-red-500/15 text-red-300 font-bold text-sm hover:bg-red-500/25 mb-4 cursor-pointer"
          >
            Anotar Gasto Hormiga
          </button>

          {carrito.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#9eb0a6]">En tu carrito</div>
              {carrito.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#1f3328] bg-white/[0.03] px-3 py-2 text-sm"
                >
                  <span className="truncate text-slate-200">
                    {item.producto} ({item.cantidad} {item.unidad})
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <strong className="text-[#00e676]">{fmtMoney(item.total, moneda)}</strong>
                    <button
                      type="button"
                      onClick={() => onDeleteCarrito(item.id)}
                      className="text-red-300 hover:text-red-200 cursor-pointer"
                      aria-label="Quitar del carrito"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-lg font-extrabold text-white">Detalle de Compras</h2>
          <button
            type="button"
            onClick={onOpenPdf}
            className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir / PDF
          </button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#1f3328]">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#00c853]/15 text-[#00e676] text-xs uppercase">
                <th className="px-3 py-2.5 text-left font-extrabold whitespace-nowrap">Fecha / Hora</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Producto</th>
                <th className="px-3 py-2.5 text-left font-extrabold">Categoría</th>
                <th className="px-3 py-2.5 text-right font-extrabold">Cant.</th>
                <th className="px-3 py-2.5 text-right font-extrabold">P. Unit.</th>
                <th className="px-3 py-2.5 text-right font-extrabold">Total</th>
                <th className="px-3 py-2.5 text-right font-extrabold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {compras.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-4 text-center text-[#9eb0a6]">
                    Sin compras registradas.
                  </td>
                </tr>
              ) : (
                compras.map((c) => {
                  const waMsg = `¡Gracias por tu atención! Detalle en Cuidapp Ahorro: ${c.producto} (${c.cantidad} ${c.unidad}) - Total: ${fmtMoney(c.total, moneda)} (${c.fecha} ${c.hora}).`;
                  return (
                    <tr key={c.id} className="border-t border-[#1b2a21] hover:bg-white/[0.03]">
                      <td className="px-3 py-2.5 whitespace-nowrap text-green-400 font-bold text-xs">
                        {c.fecha} {c.hora}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-white">
                        {c.producto}
                        {c.tiendaNombre && (
                          <div className="text-[11px] font-medium text-[#9eb0a6]">{c.tiendaNombre}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300 capitalize">{c.categoria}</td>
                      <td className="px-3 py-2.5 text-right text-slate-200 whitespace-nowrap">
                        {c.cantidad} {c.unidad}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-200">
                        {fmtMoney(c.precioUnitario, moneda)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-green-400">
                        {fmtMoney(c.total, moneda)}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={buildWhatsAppHref(c.tiendaTel, waMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-lg bg-[#00c853] text-white hover:bg-[#009624]"
                            title="Enviar por WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => onDeleteCompra(c.id)}
                            className="p-2 rounded-lg border border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25 cursor-pointer"
                            aria-label="Eliminar compra"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
