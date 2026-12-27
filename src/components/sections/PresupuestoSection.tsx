import { useEffect, useRef, useState } from 'react';
import { Download, Save, Upload, Lock } from 'lucide-react';
import type { BackupPayload, Moneda, UserProfile } from '../../types';

interface PresupuestoSectionProps {
  profile: UserProfile;
  onSaveConfig: (patch: {
    moneda: Moneda;
    presupuesto: number;
    deuda: number;
    semanas: [number, number, number, number];
  }) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (data: BackupPayload) => Promise<void>;
  onOpenReset: () => void;
}

export function PresupuestoSection({
  profile,
  onSaveConfig,
  onExportBackup,
  onImportBackup,
  onOpenReset,
}: PresupuestoSectionProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [presupuesto, setPresupuesto] = useState(String(profile.presupuesto || 0));
  const [deuda, setDeuda] = useState(String(profile.deuda || 0));
  const [moneda, setMoneda] = useState<Moneda>(profile.moneda || '$');
  const [sems, setSems] = useState<string[]>([
    String(profile.semanas?.[0] ?? 0),
    String(profile.semanas?.[1] ?? 0),
    String(profile.semanas?.[2] ?? 0),
    String(profile.semanas?.[3] ?? 0),
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPresupuesto(String(profile.presupuesto || 0));
    setDeuda(String(profile.deuda || 0));
    setMoneda(profile.moneda || '$');
    setSems([
      String(profile.semanas?.[0] ?? 0),
      String(profile.semanas?.[1] ?? 0),
      String(profile.semanas?.[2] ?? 0),
      String(profile.semanas?.[3] ?? 0),
    ]);
  }, [profile.presupuesto, profile.deuda, profile.moneda, profile.semanas]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveConfig({
        moneda,
        presupuesto: Number(presupuesto || 0),
        deuda: Number(deuda || 0),
        semanas: [
          Number(sems[0] || 0),
          Number(sems[1] || 0),
          Number(sems[2] || 0),
          Number(sems[3] || 0),
        ],
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as BackupPayload;
        await onImportBackup(parsed);
      } catch {
        // handled silently/parent toast
      }
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
      <h2 className="text-lg font-extrabold text-white mb-4">Mi Presupuesto y Sincronización</h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
        <div>
          <label className="block text-xs font-bold text-slate-200 mb-1">Presupuesto Mensual</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={presupuesto}
            onChange={(e) => setPresupuesto(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-200 mb-1">Deudas / Meta</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={deuda}
            onChange={(e) => setDeuda(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-200 mb-1">Moneda</label>
          <select
            value={moneda}
            onChange={(e) => setMoneda(e.target.value as Moneda)}
            className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
          >
            <option value="$">$ (USD)</option>
            <option value="S/">S/ (PEN)</option>
            <option value="COP $">COP $</option>
            <option value="MXN $">MXN $</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <label className="block text-xs font-bold text-slate-200 mb-1">Semana {i + 1}</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={sems[i]}
              onChange={(e) => {
                const next = [...sems];
                next[i] = e.target.value;
                setSems(next);
              }}
              className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="w-full min-h-[46px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-2 mb-3 disabled:opacity-60 cursor-pointer"
      >
        <Save className="w-4 h-4" />
        {saving ? 'Guardando en la nube...' : 'Guardar presupuesto'}
      </button>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onExportBackup}
          className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-white/10 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Guardar Respaldo
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-white/10 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          Cargar Respaldo
        </button>
        <button
          type="button"
          onClick={onOpenReset}
          className="min-h-[42px] px-3 rounded-xl border border-red-500/45 bg-red-500/15 text-red-300 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-red-500/25 cursor-pointer"
        >
          <Lock className="w-4 h-4" />
          Reiniciar (3 pasos)
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
    </div>
  );
}
