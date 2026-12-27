import { useEffect, useRef, useState } from 'react';
import {
  Save,
  Mail,
  MessageCircle,
  MapPin,
  Navigation,
  RefreshCw,
  Copy,
  Check,
  Radio,
  Plus,
  Minus,
  Headphones,
  Lock,
} from 'lucide-react';
import type { PlanTier } from '../../types';
import { buildMailtoHref, buildWhatsAppHref } from '../../utils/format';

interface ServiciosSectionProps {
  sosTelefonos: string[];
  sosEmails: string[];
  sosMensaje: string;
  planTier?: PlanTier;
  soporteWhatsApp?: string;
  soporteEmail?: string;
  onSaveSos: (phones: string[], emails: string[], mensaje: string) => Promise<void>;
  onTriggerNotfall: () => void;
}

export function ServiciosSection({
  sosTelefonos,
  sosEmails,
  sosMensaje,
  planTier = 'pro',
  soporteWhatsApp = '',
  soporteEmail = '',
  onSaveSos,
  onTriggerNotfall,
}: ServiciosSectionProps) {
  const [phones, setPhones] = useState<string[]>([
    sosTelefonos[0] || '',
    sosTelefonos[1] || '',
    sosTelefonos[2] || '',
  ]);
  const [emails, setEmails] = useState<string[]>([
    sosEmails[0] || '',
    sosEmails[1] || '',
    sosEmails[2] || '',
  ]);
  const [mensaje, setMensaje] = useState(sosMensaje || '');
  const [saving, setSaving] = useState(false);

  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [liveTracking, setLiveTracking] = useState(false);
  const [zoomSpan, setZoomSpan] = useState(0.004);
  const [copiedLink, setCopiedLink] = useState(false);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    setPhones([sosTelefonos[0] || '', sosTelefonos[1] || '', sosTelefonos[2] || '']);
  }, [sosTelefonos]);

  useEffect(() => {
    setEmails([sosEmails[0] || '', sosEmails[1] || '', sosEmails[2] || '']);
  }, [sosEmails]);

  useEffect(() => {
    setMensaje(sosMensaje || '');
  }, [sosMensaje]);

  const fetchHighPrecisionGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Tu dispositivo no admite geolocalización GPS.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsError('No se pudo obtener tu ubicación. Activa el GPS y permite el acceso en el navegador.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    fetchHighPrecisionGps();
  }, []);

  useEffect(() => {
    if (!liveTracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('Tu dispositivo no admite seguimiento GPS en vivo.');
      setLiveTracking(false);
      return;
    }
    setGpsError(null);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsError('Se perdió la señal GPS. Revisa los permisos de ubicación.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
    watchIdRef.current = id;
    return () => {
      navigator.geolocation.clearWatch(id);
      watchIdRef.current = null;
    };
  }, [liveTracking]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSos(phones, emails, mensaje);
    } finally {
      setSaving(false);
    }
  };

  const latDelta = zoomSpan * 0.72;
  const mapEmbedUrl = coords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${coords.lng - zoomSpan}%2C${coords.lat - latDelta}%2C${coords.lng + zoomSpan}%2C${coords.lat + latDelta}&layer=mapnik&marker=${coords.lat}%2C${coords.lng}`
    : '';
  const googleMapsLink = coords
    ? `https://www.google.com/maps?q=${coords.lat},${coords.lng}`
    : '';
  const googleMapsDirections = coords
    ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`
    : '';

  const handleCopyLocation = async () => {
    if (!googleMapsLink) return;
    try {
      await navigator.clipboard.writeText(googleMapsLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setGpsError('No se pudo copiar el enlace automáticamente.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Live High-Precision GPS Map */}
      <div className="rounded-[22px] border border-[#00c853]/30 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            <MapPin className="w-5 h-5 text-[#00e676]" />
            Mapa GPS de Alta Precisión
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLiveTracking((v) => !v)}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                liveTracking
                  ? 'border-[#00c853] bg-[#00c853] text-white'
                  : 'border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:text-white'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${liveTracking ? 'animate-pulse' : ''}`} />
              {liveTracking ? 'En vivo' : 'Seguir en vivo'}
            </button>
            <button
              type="button"
              onClick={fetchHighPrecisionGps}
              disabled={gpsLoading}
              className="min-h-[36px] px-3 rounded-xl border border-[#00c853]/40 bg-[#00c853]/15 text-[#00e676] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#00c853]/25 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              {gpsLoading ? 'Ubicando...' : 'Actualizar GPS'}
            </button>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-[#9eb0a6] mb-3">
          Ubicación exacta en tiempo real para compartir automáticamente cuando presiones{' '}
          <strong className="text-[#00e676]">NOTFALL</strong>.
        </p>

        {gpsError && (
          <div className="mb-3 rounded-xl border border-amber-700 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300">
            {gpsError}
          </div>
        )}

        {coords ? (
          <div className="space-y-3">
            <div className="relative w-full h-[290px] rounded-2xl overflow-hidden border border-[#1f3328] bg-[#070c09]">
              <iframe
                title="Mapa de ubicación GPS"
                src={mapEmbedUrl}
                className="w-full h-full border-0"
                loading="lazy"
              />
              <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomSpan((z) => Math.max(0.001, z / 1.8))}
                  aria-label="Acercar mapa"
                  className="w-9 h-9 rounded-xl border border-[#1f3328] bg-[#0d1410]/90 text-white grid place-items-center hover:bg-[#00c853]/25 cursor-pointer shadow-lg"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomSpan((z) => Math.min(0.08, z * 1.8))}
                  aria-label="Alejar mapa"
                  className="w-9 h-9 rounded-xl border border-[#1f3328] bg-[#0d1410]/90 text-white grid place-items-center hover:bg-[#00c853]/25 cursor-pointer shadow-lg"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1f3328] bg-white/[0.03] px-3.5 py-2.5 text-xs">
              <div className="space-y-0.5">
                <div className="font-mono font-bold text-white">
                  {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
                </div>
                <div className="text-[#00e676] font-bold">
                  Precisión aproximada: ±{coords.accuracy} m{liveTracking ? ' · GPS activo en vivo' : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyLocation()}
                  className="min-h-[36px] px-2.5 rounded-xl border border-[#1f3328] bg-white/5 hover:bg-white/10 text-slate-100 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-[#00e676]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Copiado' : 'Copiar'}
                </button>
                <a
                  href={googleMapsDirections}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-2.5 rounded-xl border border-[#00c853]/40 bg-[#00c853]/15 hover:bg-[#00c853]/25 text-[#00e676] font-bold inline-flex items-center gap-1"
                >
                  Cómo llegar
                </a>
                <a
                  href={googleMapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-extrabold inline-flex items-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Abrir en Google Maps
                </a>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#1f3328] bg-[#070c09] py-10 text-center text-sm text-[#9eb0a6]">
            {gpsLoading ? 'Buscando señal GPS de alta precisión...' : 'Pulsa "Actualizar GPS" para ver tu mapa.'}
          </div>
        )}
      </div>

      {/* NOTFALL Contacts & Email Settings */}
      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
        <h2 className="text-lg font-extrabold text-white mb-1">Configuración NOTFALL (WhatsApp y Email)</h2>
        <p className="text-xs sm:text-sm text-[#9eb0a6] mb-4">
          Tus contactos de emergencia y correos se guardan de forma privada en tu cuenta y reciben tu
          ubicación GPS precisa con enlace a Google Maps.
        </p>

        <div className="text-xs font-extrabold uppercase tracking-wider text-[#00e676] mb-2 flex items-center gap-1.5">
          <MessageCircle className="w-3.5 h-3.5" />
          Teléfonos WhatsApp
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <label className="block text-xs font-bold text-slate-200 mb-1">WhatsApp #{i + 1}</label>
              <input
                type="tel"
                maxLength={20}
                value={phones[i]}
                onChange={(e) => {
                  const next = [...phones];
                  next[i] = e.target.value;
                  setPhones(next);
                }}
                placeholder={i === 0 ? '593991234567' : 'Opcional'}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
          ))}
        </div>

        <div className="text-xs font-extrabold uppercase tracking-wider text-[#00e676] mb-2 flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5" />
          Correos electrónicos (Emails)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <label className="block text-xs font-bold text-slate-200 mb-1">Email #{i + 1}</label>
              <input
                type="email"
                maxLength={120}
                value={emails[i]}
                onChange={(e) => {
                  const next = [...emails];
                  next[i] = e.target.value;
                  setEmails(next);
                }}
                placeholder={i === 0 ? 'contacto@correo.com' : 'Opcional'}
                className="w-full min-h-[44px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
              />
            </div>
          ))}
        </div>

        <div className="mb-4">
          <label className="block text-xs font-bold text-slate-200 mb-1">
            Mensaje predeterminado (puedes escribir cualquier cosa)
          </label>
          <textarea
            rows={3}
            maxLength={400}
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            placeholder="Ej: Hola, te comparto mi ubicación desde Cuidapp..."
            className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-sm text-white resize-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Guardando...' : 'Guardar contactos'}
          </button>
          <button
            type="button"
            onClick={onTriggerNotfall}
            className="flex-1 min-h-[44px] rounded-xl border border-emerald-400/50 bg-[#00c853]/20 text-[#00e676] font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-[#00c853]/30 cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            Abrir NOTFALL (Mapa / WA / Email)
          </button>
        </div>
      </div>
      {/* Direct Support Card (Plus & Ultra) */}
      <div
        className={`rounded-[22px] border p-5 shadow-xl ${
          planTier === 'ultra'
            ? 'border-amber-500/40 bg-gradient-to-b from-[#1a160c]/95 to-[#0b110d]/95'
            : planTier === 'plus'
              ? 'border-sky-500/40 bg-gradient-to-b from-[#0d161b]/95 to-[#0b110d]/95'
              : 'border-[#1f3328] bg-[#0b110d]/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
            {planTier === 'pro' ? (
              <Lock className="w-5 h-5 text-[#9eb0a6]" />
            ) : (
              <Headphones
                className={`w-5 h-5 ${planTier === 'ultra' ? 'text-amber-300' : 'text-sky-300'}`}
              />
            )}
            Soporte Directo
          </h2>
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-black uppercase border ${
              planTier === 'ultra'
                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                : planTier === 'plus'
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'border-slate-600/50 bg-slate-800/70 text-slate-300'
            }`}
          >
            {planTier === 'ultra'
              ? 'Ultra · Prioritario'
              : planTier === 'plus'
                ? 'Plus · Incluido'
                : 'Pro · No incluido'}
          </span>
        </div>

        {planTier === 'pro' ? (
          <p className="text-xs sm:text-sm text-[#9eb0a6]">
            Tu versión actual es <strong className="text-white">Pro</strong> (solo registro). El soporte
            directo y las actualizaciones en tiempo real están incluidos en las versiones{' '}
            <strong className="text-sky-200">Plus</strong> y{' '}
            <strong className="text-amber-200">Ultra</strong>.
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-[#9eb0a6]">
              {planTier === 'ultra'
                ? 'Como usuario Ultra cuentas con atención prioritaria por WhatsApp o correo.'
                : 'Como usuario Plus tienes soporte directo para ayudarte con tu cuenta o dudas.'}
            </p>
            {soporteWhatsApp || soporteEmail ? (
              <div className="flex flex-wrap gap-2">
                {soporteWhatsApp && (
                  <a
                    href={buildWhatsAppHref(
                      soporteWhatsApp,
                      `Hola soporte Cuidapp (${planTier.toUpperCase()}), necesito ayuda con mi cuenta.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp Soporte
                  </a>
                )}
                {soporteEmail && (
                  <a
                    href={buildMailtoHref(
                      [soporteEmail],
                      `Soporte Cuidapp ${planTier.toUpperCase()}`,
                      'Hola, necesito ayuda con mi cuenta de Cuidapp.'
                    )}
                    className="flex-1 min-h-[44px] px-4 rounded-xl border border-sky-400/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-100 text-sm font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4" />
                    Email Soporte
                  </a>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#1f3328] bg-white/[0.03] px-3.5 py-2.5 text-xs text-slate-300">
                El administrador aún no ha configurado el número o correo de soporte.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
