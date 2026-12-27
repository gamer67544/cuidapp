import { FIELD_LIMITS, type Moneda, type Unidad, type Urgencia, type UserProfile } from '../types';

export function fmtMoney(val: number, moneda: Moneda = '$'): string {
  const n = Number(val || 0);
  return `${n < 0 ? '-' : ''}${moneda}${Math.abs(n).toFixed(2)}`;
}

export function ahora(): { fecha: string; hora: string } {
  const d = new Date();
  return {
    fecha: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    hora: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
  };
}

export function clampStr(raw: string, max: number): string {
  return String(raw ?? '').trim().slice(0, max);
}

export function clampNum(raw: number, min: number, max: number, decimals = 2): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return min;
  const clamped = Math.min(max, Math.max(min, n));
  return Number(clamped.toFixed(decimals));
}

export function safeFecha(raw: string): string {
  const s = String(raw ?? '').trim();
  return FIELD_LIMITS.fechaPattern.test(s) ? s : ahora().fecha;
}

export function safeHora(raw: string): string {
  const s = String(raw ?? '').trim();
  return FIELD_LIMITS.horaPattern.test(s) ? s : ahora().hora;
}

export function sanitizePhone(raw: string, max = 20): string {
  return String(raw ?? '').replace(/\D+/g, '').slice(0, max);
}

export function convertirUnidad(cantidad: number, desde: Unidad, hacia: Unidad): number {
  const peso: Partial<Record<Unidad, number>> = { kg: 1000, g: 1, lb: 453.592 };
  const vol: Partial<Record<Unidad, number>> = { lt: 1000, ml: 1 };
  if (desde === hacia) return cantidad;
  if (peso[desde] && peso[hacia]) return (cantidad * peso[desde]!) / peso[hacia]!;
  if (vol[desde] && vol[hacia]) return (cantidad * vol[desde]!) / vol[hacia]!;
  return cantidad;
}

export function infoUrgencia(u: Urgencia): { label: string; className: string; color: string } {
  switch (u) {
    case 'muy_alta':
      return { label: 'Muy Alta', className: 'bg-green-950 text-green-200 border border-green-500/60', color: '#22c55e' };
    case 'alta':
      return { label: 'Alta', className: 'bg-yellow-950 text-yellow-200 border border-yellow-500/60', color: '#eab308' };
    case 'baja':
      return { label: 'Baja', className: 'bg-orange-950 text-orange-200 border border-orange-500/60', color: '#f97316' };
    case 'muy_baja':
      return { label: 'Muy Baja', className: 'bg-red-950 text-red-200 border border-red-500/60', color: '#ef4444' };
  }
}

export function getTrialExpirationMs(profile: UserProfile): number {
  if (profile.planType === 'paid_month' && profile.paidUntil) {
    return profile.paidUntil.toMillis();
  }
  if (profile.trialExpiresAt) {
    return profile.trialExpiresAt.toMillis();
  }
  const baseMs = profile.createdAt ? profile.createdAt.toMillis() : Date.now();
  return baseMs + (profile.trialDays || 30) * 86_400_000;
}

export function getDiasRestantesPrueba(profile: UserProfile, isAdminUser: boolean): number {
  if (isAdminUser || profile.role === 'admin') return 999;
  const plan = profile.planType || (profile.paid ? 'paid_month' : 'trial');
  if (plan === 'paid_month') {
    if (profile.paidUntil) {
      return Math.ceil((profile.paidUntil.toMillis() - Date.now()) / 86_400_000);
    }
    return profile.paid ? 30 : 0;
  }
  if (plan === 'trial') {
    const expMs = profile.trialExpiresAt
      ? profile.trialExpiresAt.toMillis()
      : (profile.createdAt ? profile.createdAt.toMillis() : Date.now()) + (profile.trialDays || 30) * 86_400_000;
    return Math.ceil((expMs - Date.now()) / 86_400_000);
  }
  return 0;
}

export function formatIsoDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function buildWhatsAppHref(phone: string, text: string): string {
  const clean = sanitizePhone(phone, 20);
  const query = clean ? `phone=${clean}&text=${encodeURIComponent(text)}` : `text=${encodeURIComponent(text)}`;
  return `https://api.whatsapp.com/send?${query}`;
}

export function sanitizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase().slice(0, FIELD_LIMITS.sosEmailMax);
}

export function buildMailtoHref(emails: string[], subject: string, body: string): string {
  const to = emails.map(sanitizeEmail).filter(Boolean).join(',');
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const DEVICE_STORAGE_KEY = 'cuidapp_device_id_v1';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && existing.length >= 6 && existing.length <= FIELD_LIMITS.deviceIdMax) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const clean = generated.slice(0, FIELD_LIMITS.deviceIdMax);
    localStorage.setItem(DEVICE_STORAGE_KEY, clean);
    return clean;
  } catch {
    return `dev-${Date.now()}`.slice(0, FIELD_LIMITS.deviceIdMax);
  }
}

export function getDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let os = 'Dispositivo';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/macintosh|mac os/i.test(ua)) os = 'Mac';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Navegador';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';

  return `${browser} · ${os}`.slice(0, FIELD_LIMITS.deviceLabelMax);
}

export async function compressReceiptImage(file: File): Promise<{
  dataUrl: string;
  fileName: string;
  mimeType: string;
}> {
  const fileName = clampStr(file.name || 'comprobante.jpg', FIELD_LIMITS.receiptFileNameMax);
  if (!file.type.startsWith('image/')) {
    throw new Error('Por favor adjunta una imagen (JPG, PNG o WEBP) del comprobante de pago.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('La imagen no es válida.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const trySizes = [720, 540, 420];
        const tryQualities = [0.6, 0.45, 0.35];

        for (const maxW of trySizes) {
          const scale = img.width > maxW ? maxW / img.width : 1;
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('No se pudo procesar la imagen.'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          for (const q of tryQualities) {
            const dataUrl = canvas.toDataURL('image/jpeg', q);
            if (dataUrl.length <= FIELD_LIMITS.receiptDataMax - 1000) {
              resolve({ dataUrl, fileName, mimeType: 'image/jpeg' });
              return;
            }
          }
        }
        reject(new Error('La imagen es demasiado pesada. Intenta con una captura más pequeña.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function exportComprasCsv(
  compras: Array<{
    fecha: string;
    hora: string;
    producto: string;
    categoria: string;
    cantidad: number;
    unidad: string;
    precioUnitario: number;
    total: number;
  }>
): void {
  const rows = [
    ['Fecha', 'Hora', 'Producto', 'Categoria', 'Cantidad', 'Unidad', 'Precio Unit.', 'Total'],
    ...compras.map((c) => [
      c.fecha,
      c.hora,
      c.producto,
      c.categoria,
      c.cantidad,
      c.unidad,
      c.precioUnitario,
      c.total,
    ]),
  ];
  const csv = rows
    .map((r) => r.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(';'))
    .join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Cuidapp_${ahora().fecha}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
