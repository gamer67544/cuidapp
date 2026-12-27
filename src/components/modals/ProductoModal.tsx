import { useState } from 'react';
import { X } from 'lucide-react';
import type { Categoria, Unidad } from '../../types';

interface ProductoModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (input: {
    codigo: string;
    nombre: string;
    categoria: Categoria;
    unidad: Unidad;
    precio: number;
  }) => Promise<void>;
}

export function ProductoModal({ open, onClose, onSave }: ProductoModalProps) {
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState<Categoria>('comida');
  const [unidad, setUnidad] = useState<Unidad>('kg');
  const [precio, setPrecio] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numPrecio = Number(precio);
    if (!codigo.trim() || !nombre.trim() || !numPrecio || numPrecio <= 0) return;
    setSaving(true);
    try {
      await onSave({ codigo, nombre, categoria, unidad, precio: numPrecio });
      setCodigo('');
      setNombre('');
      setPrecio('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-[22px] border border-[#00c853]/30 bg-[#0d1410] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-black text-white">Nuevo Producto</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Código</label>
            <input
              type="text"
              required
              maxLength={30}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="ARR-02"
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Nombre</label>
            <input
              type="text"
              required
              maxLength={100}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Arroz integral"
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Categoría</label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as Categoria)}
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            >
              <option value="comida">Comida</option>
              <option value="hogar">Hogar</option>
              <option value="hormiga">Hormiga</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Unidad</label>
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value as Unidad)}
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            >
              <option value="kg">kg</option>
              <option value="lb">lb</option>
              <option value="g">g</option>
              <option value="lt">lt</option>
              <option value="ml">ml</option>
              <option value="und">und</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">Precio</label>
            <input
              type="number"
              required
              step="0.01"
              min="0.01"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              placeholder="1.20"
              className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-[#1f3328] bg-white/5 text-white font-bold text-sm hover:bg-white/10 cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </form>
    </div>
  );
}
