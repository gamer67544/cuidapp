import { useRef, useState } from 'react';
import { Clock, Upload, ShieldAlert, CheckCircle2, LogOut, FileImage } from 'lucide-react';
import type { AccessStatus, AppPricingSettings } from '../types';
import { compressReceiptImage, fmtMoney } from '../utils/format';
import { getTierPrice, PLAN_TIERS } from '../utils/plans';

interface AccessRequestScreenProps {
  displayName: string;
  email: string;
  accessStatus: AccessStatus;
  hasReceipt: boolean;
  isExpired: boolean;
  expiredReason: string | null;
  pricing?: AppPricingSettings | null;
  onSubmitReceipt: (input: {
    fileName: string;
    mimeType: string;
    receiptData: string;
    note: string;
  }) => Promise<void>;
  onSignOut: () => void;
}

export function AccessRequestScreen({
  displayName,
  email,
  accessStatus,
  hasReceipt,
  isExpired,
  expiredReason,
  pricing,
  onSubmitReceipt,
  onSignOut,
}: AccessRequestScreenProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [receiptData, setReceiptData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentOk, setSentOk] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptData(compressed.dataUrl);
      setFileName(compressed.fileName);
      setMimeType(compressed.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el comprobante.');
      setReceiptData('');
      setFileName('');
      setMimeType('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!receiptData) {
      setError('Debes adjuntar la imagen del comprobante de pago antes de enviar la solicitud.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitReceipt({
        fileName: fileName || 'comprobante.jpg',
        mimeType: mimeType || 'image/jpeg',
        receiptData,
        note: note.trim(),
      });
      setSentOk(true);
      setNote('');
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      let detail = '';
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        detail = parsed?.error || raw;
      } catch {
        detail = raw;
      }
      setError(
        detail
          ? `No se pudo enviar el comprobante: ${detail}`
          : 'No se pudo enviar el comprobante. Inténtalo de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isWaitingReview = accessStatus === 'pending' && (hasReceipt || sentOk) && !isExpired;
  const isBlockedOrRejected = accessStatus === 'blocked' || accessStatus === 'rejected';

  return (
    <section className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-[radial-gradient(circle_at_top_center,#0c2215_0%,#050806_60%,#000000_100%)]">
      <div className="w-full max-w-md my-auto rounded-[26px] border border-[#00c853]/30 bg-[#0d1410]/95 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
        <div className="cuidapp-logo-gradient text-[2.4rem] font-black text-center leading-none mb-2 select-none">
          Cuidapp
        </div>

        <div className="text-center mb-4">
          <div className="text-sm font-bold text-white">{displayName}</div>
          <div className="text-xs text-[#9eb0a6]">{email}</div>
        </div>

        {isWaitingReview ? (
          <div className="rounded-2xl border border-amber-600/50 bg-amber-500/10 p-4 text-center mb-4">
            <Clock className="w-8 h-8 text-amber-400 mx-auto mb-2" />
            <h2 className="text-base font-black text-amber-200 mb-1">
              Solicitud enviada al administrador
            </h2>
            <p className="text-xs text-amber-100/80">
              Tu comprobante de pago ya está listo para revisión. Cuando el administrador autorice tu
              cuenta (como prueba o mes pagado), esta pantalla se desbloqueará automáticamente.
            </p>
          </div>
        ) : isExpired ? (
          <div className="rounded-2xl border border-red-600/50 bg-red-500/10 p-4 text-center mb-4">
            <ShieldAlert className="w-8 h-8 text-red-400 mx-auto mb-2" />
            <h2 className="text-base font-black text-red-200 mb-1">Cuenta bloqueada por vencimiento</h2>
            <p className="text-xs text-red-100/80">
              {expiredReason || 'Tu período de prueba o mes pagado ha finalizado. Adjunta tu nuevo comprobante de pago para renovar.'}
            </p>
          </div>
        ) : isBlockedOrRejected ? (
          <div className="rounded-2xl border border-red-600/50 bg-red-500/10 p-4 text-center mb-4">
            <ShieldAlert className="w-8 h-8 text-red-400 mx-auto mb-2" />
            <h2 className="text-base font-black text-red-200 mb-1">
              {accessStatus === 'rejected' ? 'Solicitud rechazada' : 'Cuenta bloqueada'}
            </h2>
            <p className="text-xs text-red-100/80">
              Adjunta un comprobante de pago válido para volver a solicitar autorización del administrador.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#00c853]/30 bg-[#00c853]/10 p-3.5 text-center mb-4">
            <h2 className="text-sm font-black text-[#00e676] mb-1">
              Autorización requerida para ingresar
            </h2>
            <p className="text-xs text-[#9eb0a6]">
              Adjunta tu comprobante de pago para enviar la solicitud de acceso al administrador.
            </p>
          </div>
        )}

        {pricing && (
          <div className="rounded-2xl border border-[#00c853]/35 bg-[#08120c] p-3.5 mb-4 space-y-2.5 text-xs">
            <div className="font-extrabold text-[#00e676] uppercase tracking-wide text-[11px]">
              Versiones disponibles (mensual)
            </div>
            <div className="grid grid-cols-1 gap-2">
              {(['pro', 'plus', 'ultra'] as const).map((tierId) => {
                const meta = PLAN_TIERS[tierId];
                const price = getTierPrice(pricing, tierId);
                return (
                  <div
                    key={tierId}
                    className={`rounded-xl border px-3 py-2.5 ${
                      tierId === 'ultra'
                        ? 'border-amber-500/45 bg-amber-500/10'
                        : tierId === 'plus'
                          ? 'border-sky-500/45 bg-sky-500/10'
                          : 'border-[#1f3328] bg-[#0c1610]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-black text-sm text-white">Cuidapp {meta.name}</span>
                      {price > 0 && (
                        <span
                          className={`text-sm font-black ${
                            tierId === 'ultra'
                              ? 'text-amber-300'
                              : tierId === 'plus'
                                ? 'text-sky-200'
                                : 'text-[#00e676]'
                          }`}
                        >
                          {fmtMoney(price, pricing.monedaPrecio)}/mes
                        </span>
                      )}
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-slate-200">
                      {meta.features.map((f) => (
                        <li key={f}>✓ {f}</li>
                      ))}
                      {meta.excluded?.map((f) => (
                        <li key={f} className="text-[#9eb0a6]">✕ {f}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            {pricing.cobroIaGlobal && pricing.precioIaMensual > 0 && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-100 font-bold">Orven IA adicional (Plus)</span>
                <span className="font-black text-amber-300">
                  {fmtMoney(pricing.precioIaMensual, pricing.monedaPrecio)}/mes
                </span>
              </div>
            )}
            {pricing.notaPago && (
              <div className="rounded-xl border border-[#1f3328] bg-white/[0.03] px-3 py-2 text-[11px] text-slate-200 whitespace-pre-line">
                {pricing.notaPago}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">
              Comprobante de pago (imagen)
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full min-h-[46px] rounded-xl border border-dashed border-[#00c853]/60 bg-[#0a100c] text-sm font-bold text-[#00e676] flex items-center justify-center gap-2 hover:bg-[#00c853]/10 cursor-pointer"
            >
              {receiptData ? <FileImage className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
              {fileName || 'Seleccionar captura o foto del pago'}
            </button>
            {receiptData && (
              <div className="mt-2 rounded-xl overflow-hidden border border-[#1f3328] bg-black/40 p-1">
                <img
                  src={receiptData}
                  alt="Vista previa comprobante"
                  className="max-h-44 w-full object-contain rounded-lg"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-200 mb-1">
              Referencia o mensaje al admin (opcional)
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej: Transferencia #12345 Banco Pichincha, solicito plan mensual o prueba."
              className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-sm text-white resize-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-800 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-300">
              {error}
            </div>
          )}

          {sentOk && (
            <div className="rounded-xl border border-green-800 bg-green-500/15 px-3 py-2 text-xs font-bold text-green-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Comprobante enviado al administrador.
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-2xl bg-gradient-to-br from-[#00c853] to-[#00a144] text-white font-extrabold text-sm uppercase tracking-wider shadow-lg hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Enviando...'
              : isWaitingReview
              ? 'Actualizar comprobante'
              : 'Enviar solicitud al admin'}
          </button>
        </form>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[42px] mt-3 rounded-xl border border-[#1f3328] bg-white/5 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 hover:bg-white/10 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Cerrar sesión
        </button>
      </div>
    </section>
  );
}
