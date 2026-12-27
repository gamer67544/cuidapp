import { useState } from 'react';
import { Lock } from 'lucide-react';

interface ConfirmResetModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmReset: () => Promise<void>;
}

export function ConfirmResetModal({ open, onClose, onConfirmReset }: ConfirmResetModalProps) {
  const [step, setStep] = useState(1);
  const [working, setWorking] = useState(false);

  if (!open) return null;

  const handleCancel = () => {
    setStep(1);
    onClose();
  };

  const handleNext = async () => {
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    setWorking(true);
    try {
      await onConfirmReset();
      setStep(1);
      onClose();
    } finally {
      setWorking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !working) handleCancel();
      }}
    >
      <div className="w-full max-w-sm rounded-[22px] border border-red-500/40 bg-[#0d1410] p-5 shadow-2xl">
        <div className="flex items-center gap-2 text-red-300 font-black text-lg mb-2">
          <Lock className="w-5 h-5" />
          Seguridad (Paso {step} de 3)
        </div>
        <p className="text-sm text-[#9eb0a6] mb-5">
          {step === 1 && '¿Deseas reiniciar todos tus datos en la nube a cero?'}
          {step === 2 && 'Se borrarán compras, gastos generales, carrito e historial de chat.'}
          {step === 3 && 'Última confirmación: esta acción no se puede deshacer.'}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={working}
            onClick={handleNext}
            className="flex-1 min-h-[44px] rounded-xl border border-red-500/50 bg-red-500/20 text-red-200 font-bold text-sm hover:bg-red-500/30 disabled:opacity-60 cursor-pointer"
          >
            {working ? 'Reiniciando...' : `Confirmar (${step}/3)`}
          </button>
          <button
            type="button"
            disabled={working}
            onClick={handleCancel}
            className="flex-1 min-h-[44px] rounded-xl border border-[#1f3328] bg-white/5 text-white font-bold text-sm hover:bg-white/10 cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
