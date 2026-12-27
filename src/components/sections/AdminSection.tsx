import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Crown,
  RefreshCw,
  CheckCircle2,
  Clock,
  FileImage,
  Ban,
  Smartphone,
  X,
  Trash2,
  DollarSign,
  Bot,
  Save,
  RotateCcw,
  AlertTriangle,
  ShieldAlert,
  Activity,
  Users,
  LogOut,
  Send,
  Brain,
} from 'lucide-react';
import { AiTrainingPanel } from './AiTrainingPanel';
import type {
  ActivityAction,
  ActivityLog,
  AppPricingSettings,
  Moneda,
  PlanTier,
  UserProfile,
  UserReceipt,
  WarningSeverity,
} from '../../types';
import {
  adminClearWarning,
  adminDeleteUserAccount,
  adminRevokeAiForUnpaidUsers,
  adminSendWarning,
  adminUpdateUserSubscription,
  DEFAULT_APP_PRICING,
  deleteActivityLogAdmin,
  getAppPricingSettings,
  getUserAiReceipt,
  getUserPrivateInfo,
  getUserReceipt,
  listActivityLogsAdmin,
  listAllUsersAdmin,
  saveAppPricingSettings,
  type AdminUserAction,
} from '../../services/cuidappDb';
import { formatIsoDate, getDiasRestantesPrueba, getTrialExpirationMs } from '../../utils/format';
import { getEffectivePlanTier, PLAN_TIERS } from '../../utils/plans';

interface AdminSectionProps {
  currentAdminUid: string;
  onToast: (msg: string) => void;
}

const MONEDAS: Moneda[] = ['$', 'S/', 'COP $', 'MXN $'];

const WARNING_PRESETS = [
  {
    label: 'Pago pendiente',
    severity: 'warning' as WarningSeverity,
    text: 'Por favor envía tu comprobante de pago mensual para evitar el bloqueo de tu cuenta.',
  },
  {
    label: 'Actividad sospechosa',
    severity: 'urgent' as WarningSeverity,
    text: 'Detectamos actividad sospechosa en tu cuenta. Si continúa, tu acceso será bloqueado.',
  },
  {
    label: 'No compartir cuenta',
    severity: 'warning' as WarningSeverity,
    text: 'Recuerda que tu cuenta es personal y solo debe usarse en un dispositivo autorizado.',
  },
];

const ACTION_LABELS: Record<ActivityAction, string> = {
  login: 'Inicio de sesión',
  logout: 'Cierre de sesión',
  forced_logout: 'Sesión cerrada por admin',
  device_conflict: 'Intento en otro equipo',
  open_section: 'Abrió sección',
  orven_query: 'Consulta Orven IA',
  orven_blocked: 'Intento IA sin acceso',
  purchase_added: 'Compra registrada',
  expense_added: 'Gasto general',
  product_added: 'Producto agregado',
  cart_checkout: 'Cobro de carrito',
  receipt_submitted: 'Comprobante App enviado',
  ai_receipt_submitted: 'Comprobante IA enviado',
  notfall_opened: 'Abrió NOTFALL',
  warning_seen: 'Vio advertencia',
  export_backup: 'Exportó respaldo',
  reset_data: 'Reinició sus datos',
};

function getAiDaysRemaining(u: UserProfile): number {
  const ms = u.aiPaidUntil?.toMillis?.() ?? 0;
  if (!ms) return 0;
  return Math.max(0, Math.ceil((ms - Date.now()) / 86_400_000));
}

function isUserPaidForAi(u: UserProfile): boolean {
  if (getEffectivePlanTier(u, u.role === 'admin') === 'ultra') return true;
  if (u.aiMode === 'free') return true;
  if (u.aiMode === 'paid' && getAiDaysRemaining(u) > 0) return true;
  return false;
}

export function AdminSection({ currentAdminUid, onToast }: AdminSectionProps) {
  const [tab, setTab] = useState<'users' | 'training' | 'activity'>('users');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [trialInputs, setTrialInputs] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Activity log state
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logFilterMode, setLogFilterMode] = useState<'all' | 'suspicious'>('all');
  const [logUserFilter, setLogUserFilter] = useState<string>('all');

  // Global pricing, tiers, support & AI billing config
  const [monedaPrecio, setMonedaPrecio] = useState<Moneda>(DEFAULT_APP_PRICING.monedaPrecio);
  const [precioPlanInput, setPrecioPlanInput] = useState('0');
  const [precioPlusInput, setPrecioPlusInput] = useState('0');
  const [precioUltraInput, setPrecioUltraInput] = useState('0');
  const [precioIaInput, setPrecioIaInput] = useState('0');
  const [cobroIaGlobal, setCobroIaGlobal] = useState(false);
  const [soporteWhatsApp, setSoporteWhatsApp] = useState('');
  const [soporteEmail, setSoporteEmail] = useState('');
  const [notaPago, setNotaPago] = useState('');
  const [savingPricing, setSavingPricing] = useState(false);
  const [loadedPricing, setLoadedPricing] = useState<AppPricingSettings | null>(null);

  const [receiptModal, setReceiptModal] = useState<{
    title: string;
    displayName: string;
    email: string;
    receipt: UserReceipt | null;
    loading: boolean;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    uid: string;
    displayName: string;
    email: string;
  } | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  const [warningModal, setWarningModal] = useState<{
    uid: string;
    displayName: string;
    existingText: string;
  } | null>(null);
  const [warningText, setWarningText] = useState('');
  const [warningSeverity, setWarningSeverity] = useState<WarningSeverity>('warning');
  const [sendingWarning, setSendingWarning] = useState(false);

  const [bulkRevokeOpen, setBulkRevokeOpen] = useState(false);
  const [bulkRevoking, setBulkRevoking] = useState(false);

  const loadPricing = useCallback(async () => {
    const cfg = await getAppPricingSettings();
    if (cfg) {
      setLoadedPricing(cfg);
      setMonedaPrecio(cfg.monedaPrecio || '$');
      setPrecioPlanInput(String(cfg.precioProMensual ?? cfg.precioPlanMensual ?? 0));
      setPrecioPlusInput(String(cfg.precioPlusMensual ?? 0));
      setPrecioUltraInput(String(cfg.precioUltraMensual ?? 0));
      setPrecioIaInput(String(cfg.precioIaMensual ?? 0));
      setCobroIaGlobal(Boolean(cfg.cobroIaGlobal));
      setSoporteWhatsApp(cfg.soporteWhatsApp || '');
      setSoporteEmail(cfg.soporteEmail || '');
      setNotaPago(cfg.notaPago || '');
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listAllUsersAdmin();
      const sorted = [...list].sort((a, b) => {
        const aPending = a.accessStatus === 'pending' || a.aiAccessStatus === 'pending' ? 0 : 1;
        const bPending = b.accessStatus === 'pending' || b.aiAccessStatus === 'pending' ? 0 : 1;
        if (aPending !== bPending) return aPending - bPending;
        return (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0);
      });
      setUsers(sorted);

      const emailEntries = await Promise.all(
        sorted.map(async (u) => {
          try {
            const info = await getUserPrivateInfo(u.uid);
            return [u.uid, info?.email || 'Sin correo'] as const;
          } catch {
            return [u.uid, 'No disponible'] as const;
          }
        })
      );
      setEmails(Object.fromEntries(emailEntries));
    } catch {
      onToast('No se pudo cargar la lista de usuarios.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const rows = await listActivityLogsAdmin(150);
      setLogs(rows);
    } catch {
      onToast('No se pudo cargar el registro de actividad.');
    } finally {
      setLoadingLogs(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadUsers();
    void loadPricing();
    void loadLogs();
  }, [loadUsers, loadPricing, loadLogs]);

  const unpaidAiUsers = useMemo(() => {
    return users.filter(
      (u) =>
        u.uid !== currentAdminUid &&
        u.role !== 'admin' &&
        u.aiMode !== 'blocked' &&
        !isUserPaidForAi(u)
    );
  }, [users, currentAdminUid]);

  const suspiciousCount = useMemo(
    () => logs.filter((l) => l.suspicious).length,
    [logs]
  );

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (logFilterMode === 'suspicious' && !l.suspicious) return false;
      if (logUserFilter !== 'all' && l.uid !== logUserFilter) return false;
      return true;
    });
  }, [logs, logFilterMode, logUserFilter]);

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPricing(true);
    try {
      const proPrice = Math.max(0, Number(precioPlanInput) || 0);
      const plusPrice = Math.max(0, Number(precioPlusInput) || 0);
      const ultraPrice = Math.max(0, Number(precioUltraInput) || 0);
      const aiPrice = Math.max(0, Number(precioIaInput) || 0);
      await saveAppPricingSettings({
        monedaPrecio,
        precioPlanMensual: proPrice,
        precioProMensual: proPrice,
        precioPlusMensual: plusPrice,
        precioUltraMensual: ultraPrice,
        precioIaMensual: aiPrice,
        cobroIaGlobal,
        soporteWhatsApp: soporteWhatsApp.trim(),
        soporteEmail: soporteEmail.trim(),
        notaPago: notaPago.trim(),
      });
      setLoadedPricing({
        monedaPrecio,
        precioPlanMensual: proPrice,
        precioProMensual: proPrice,
        precioPlusMensual: plusPrice,
        precioUltraMensual: ultraPrice,
        precioIaMensual: aiPrice,
        cobroIaGlobal,
        soporteWhatsApp: soporteWhatsApp.trim(),
        soporteEmail: soporteEmail.trim(),
        notaPago: notaPago.trim(),
        updatedAt: loadedPricing?.updatedAt ?? null,
      });
      onToast('Precios Pro / Plus / Ultra y datos de soporte guardados.');
    } catch {
      onToast('No se pudieron guardar los precios.');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleAction = async (targetUid: string, action: AdminUserAction, msg: string) => {
    setBusyUid(targetUid);
    try {
      await adminUpdateUserSubscription(targetUid, action);
      onToast(msg);
      await loadUsers();
    } catch {
      onToast('No se pudo actualizar la cuenta.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleBulkRevokeAi = async () => {
    setBulkRevoking(true);
    try {
      const targetIds = unpaidAiUsers.map((u) => u.uid);
      const count = await adminRevokeAiForUnpaidUsers(targetIds);
      // Also turn on global AI billing mode so new/inherited unpaid users stay blocked
      if (!cobroIaGlobal) {
        setCobroIaGlobal(true);
        const proPrice = Math.max(0, Number(precioPlanInput) || 0);
        await saveAppPricingSettings({
          monedaPrecio,
          precioPlanMensual: proPrice,
          precioProMensual: proPrice,
          precioPlusMensual: Math.max(0, Number(precioPlusInput) || 0),
          precioUltraMensual: Math.max(0, Number(precioUltraInput) || 0),
          precioIaMensual: Math.max(0, Number(precioIaInput) || 0),
          cobroIaGlobal: true,
          soporteWhatsApp: soporteWhatsApp.trim(),
          soporteEmail: soporteEmail.trim(),
          notaPago: notaPago.trim(),
        });
      }
      onToast(`Se quitó Orven IA a ${count} cuenta(s) que no han pagado.`);
      setBulkRevokeOpen(false);
      await loadUsers();
    } catch {
      onToast('No se pudo quitar la IA masivamente.');
    } finally {
      setBulkRevoking(false);
    }
  };

  const openWarningModal = (uid: string, displayName: string, existingText = '') => {
    setWarningModal({ uid, displayName, existingText });
    setWarningText(existingText || '');
    setWarningSeverity('warning');
  };

  const handleSendWarning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warningModal) return;
    if (!warningText.trim()) {
      onToast('Escribe el mensaje de advertencia.');
      return;
    }
    setSendingWarning(true);
    try {
      await adminSendWarning(warningModal.uid, warningText.trim(), warningSeverity);
      onToast(`Advertencia enviada a ${warningModal.displayName}.`);
      setWarningModal(null);
      await loadUsers();
    } catch {
      onToast('No se pudo enviar la advertencia.');
    } finally {
      setSendingWarning(false);
    }
  };

  const handleClearWarning = async () => {
    if (!warningModal) return;
    setSendingWarning(true);
    try {
      await adminClearWarning(warningModal.uid);
      onToast('Advertencia retirada.');
      setWarningModal(null);
      await loadUsers();
    } catch {
      onToast('No se pudo quitar la advertencia.');
    } finally {
      setSendingWarning(false);
    }
  };

  const handleViewReceipt = async (u: UserProfile, kind: 'app' | 'ai') => {
    const title = kind === 'ai' ? 'Comprobante de Orven IA' : 'Comprobante de pago (App)';
    setReceiptModal({
      title,
      displayName: u.displayName,
      email: emails[u.uid] || '',
      receipt: null,
      loading: true,
    });
    try {
      const rec = kind === 'ai' ? await getUserAiReceipt(u.uid) : await getUserReceipt(u.uid);
      setReceiptModal({
        title,
        displayName: u.displayName,
        email: emails[u.uid] || '',
        receipt: rec,
        loading: false,
      });
    } catch {
      setReceiptModal({
        title,
        displayName: u.displayName,
        email: emails[u.uid] || '',
        receipt: null,
        loading: false,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingUid(deleteTarget.uid);
    try {
      await adminDeleteUserAccount(deleteTarget.uid);
      onToast(`Cuenta de ${deleteTarget.displayName} eliminada.`);
      setDeleteTarget(null);
      await loadUsers();
    } catch {
      onToast('No se pudo eliminar la cuenta.');
    } finally {
      setDeletingUid(null);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    try {
      await deleteActivityLogAdmin(logId);
      setLogs((prev) => prev.filter((l) => l.id !== logId));
    } catch {
      onToast('No se pudo borrar el registro.');
    }
  };

  const pendingCount = users.filter(
    (u) =>
      u.uid !== currentAdminUid &&
      u.role !== 'admin' &&
      (u.accessStatus === 'pending' || u.aiAccessStatus === 'pending')
  ).length;

  return (
    <div className="space-y-4">
      {/* Top Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`min-h-[40px] px-4 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer transition ${
            tab === 'users'
              ? 'border-[#00c853] bg-[#00c853]/20 text-[#00e676]'
              : 'border-[#1f3328] bg-[#0b110d] text-[#9eb0a6] hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          Cuentas y Planes
          {pendingCount > 0 && (
            <span className="rounded-full bg-amber-500/25 border border-amber-500/50 px-2 py-0.5 text-[11px] text-amber-200">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('training')}
          className={`min-h-[40px] px-4 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer transition ${
            tab === 'training'
              ? 'border-[#00c853] bg-[#00c853]/20 text-[#00e676]'
              : 'border-[#1f3328] bg-[#0b110d] text-[#9eb0a6] hover:text-white'
          }`}
        >
          <Brain className="w-4 h-4" />
          Entrenar IA
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('activity');
            void loadLogs();
          }}
          className={`min-h-[40px] px-4 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer transition ${
            tab === 'activity'
              ? 'border-[#00c853] bg-[#00c853]/20 text-[#00e676]'
              : 'border-[#1f3328] bg-[#0b110d] text-[#9eb0a6] hover:text-white'
          }`}
        >
          <Activity className="w-4 h-4" />
          Actividad y Seguridad
          {suspiciousCount > 0 && (
            <span className="rounded-full bg-red-500/25 border border-red-500/50 px-2 py-0.5 text-[11px] text-red-200">
              {suspiciousCount} alerta(s)
            </span>
          )}
        </button>
      </div>

      {tab === 'users' && (
        <>
          {/* Global Pricing & AI Billing Mode Card */}
          <form
            onSubmit={(e) => void handleSavePricing(e)}
            className="rounded-[22px] border border-amber-500/25 bg-gradient-to-b from-[#141a10]/95 to-[#0b110d]/95 p-5 shadow-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-amber-400" />
                Precios (Pro / Plus / Ultra), IA y Soporte
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCobroIaGlobal((v) => !v)}
                  className={`min-h-[36px] px-3 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    cobroIaGlobal
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-[#00c853]/50 bg-[#00c853]/15 text-[#00e676]'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  {cobroIaGlobal ? 'IA Plus: cobro extra ACTIVO' : 'IA Plus: incluida'}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkRevokeOpen(true)}
                  disabled={unpaidAiUsers.length === 0}
                  className="min-h-[36px] px-3 rounded-xl border border-red-500/50 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Quitar IA a impagos ({unpaidAiUsers.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 mb-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Moneda</label>
                <select
                  value={monedaPrecio}
                  onChange={(e) => setMonedaPrecio(e.target.value as Moneda)}
                  className="w-full min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                >
                  {MONEDAS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Pro ({monedaPrecio}/mes)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={precioPlanInput}
                  onChange={(e) => setPrecioPlanInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-sky-200 mb-1">
                  Plus ({monedaPrecio}/mes)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={precioPlusInput}
                  onChange={(e) => setPrecioPlusInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-sky-500/40 bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-amber-200 mb-1">
                  Ultra ({monedaPrecio}/mes)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={precioUltraInput}
                  onChange={(e) => setPrecioUltraInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-amber-500/40 bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  IA extra ({monedaPrecio}/mes)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={precioIaInput}
                  onChange={(e) => setPrecioIaInput(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  WhatsApp de Soporte (Plus y Ultra)
                </label>
                <input
                  type="tel"
                  maxLength={20}
                  value={soporteWhatsApp}
                  onChange={(e) => setSoporteWhatsApp(e.target.value)}
                  placeholder="Ej: 593991234567"
                  className="w-full min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Email de Soporte (Plus y Ultra)
                </label>
                <input
                  type="email"
                  maxLength={120}
                  value={soporteEmail}
                  onChange={(e) => setSoporteEmail(e.target.value)}
                  placeholder="Ej: soporte@tudominio.com"
                  className="w-full min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Datos o nota de pago (visible para los usuarios al subir comprobante)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={notaPago}
                onChange={(e) => setNotaPago(e.target.value)}
                placeholder="Ej: Banco Pichincha Cta. Ahorros #123456789 · Titular: ..."
                className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-sm text-white resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-[#9eb0a6]">
                <strong>Pro:</strong> solo registro (sin actualizaciones, soporte ni IA) ·{' '}
                <strong>Plus:</strong> actualizaciones, soporte e IA ·{' '}
                <strong>Ultra:</strong> soporte prioritario, actualizaciones e IA siempre incluida.
              </p>
              <button
                type="submit"
                disabled={savingPricing}
                className="min-h-[38px] px-4 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingPricing ? 'Guardando...' : 'Guardar configuración'}
              </button>
            </div>
          </form>

          {/* Users & Authorizations Table */}
          <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Crown className="w-5 h-5 text-amber-400" />
                  Administración de Cuentas y Autorizaciones
                </h2>
                {pendingCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 border border-amber-500/50 px-2.5 py-0.5 text-xs font-extrabold text-amber-300">
                    {pendingCount} pendiente(s)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadUsers();
                  void loadPricing();
                }}
                disabled={loading}
                className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[#9eb0a6] mb-4">
              Controla accesos, quita o activa <strong>Orven IA</strong> por usuario, envía{' '}
              <strong>advertencias en vivo</strong>, libera y cierra sesión remotamente o elimina cuentas.
            </p>

            <div className="overflow-x-auto rounded-xl border border-[#1f3328]">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-[#00c853]/15 text-[#00e676] text-xs uppercase">
                    <th className="px-3 py-2.5 text-left font-extrabold">Usuario y Correo</th>
                    <th className="px-3 py-2.5 text-left font-extrabold">Comprobante</th>
                    <th className="px-3 py-2.5 text-left font-extrabold">Estado / Plan</th>
                    <th className="px-3 py-2.5 text-left font-extrabold">Orven IA</th>
                    <th className="px-3 py-2.5 text-left font-extrabold">Dispositivo</th>
                    <th className="px-3 py-2.5 text-left font-extrabold">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-5 text-center text-[#9eb0a6]">
                        Cargando usuarios desde Firebase...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-5 text-center text-[#9eb0a6]">
                        Sin usuarios registrados todavía.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const isSelfAdmin = u.uid === currentAdminUid || u.role === 'admin';
                      const status = u.accessStatus || 'approved';
                      const plan = u.planType || (u.paid ? 'paid_month' : 'trial');
                      const dias = getDiasRestantesPrueba(u, u.role === 'admin');
                      const expDate = formatIsoDate(getTrialExpirationMs(u));
                      const hasUnreadWarn =
                        Boolean(u.adminWarningText) &&
                        (u.adminWarningAt?.toMillis?.() ?? 0) >
                          (u.adminWarningSeenAt?.toMillis?.() ?? 0);

                      let badgeText = 'Admin';
                      let badgeClass = 'bg-emerald-950 text-emerald-300 border border-emerald-500/40';
                      if (!isSelfAdmin) {
                        if (status === 'pending') {
                          badgeText = 'Pendiente';
                          badgeClass = 'bg-amber-950 text-amber-300 border border-amber-500/50';
                        } else if (status === 'rejected') {
                          badgeText = 'Rechazado';
                          badgeClass = 'bg-red-950 text-red-300 border border-red-500/50';
                        } else if (status === 'blocked') {
                          badgeText = 'Bloqueado';
                          badgeClass = 'bg-red-950 text-red-300 border border-red-500/50';
                        } else if (dias <= 0) {
                          badgeText = `Vencido (${plan === 'paid_month' ? 'Mes' : 'Prueba'})`;
                          badgeClass = 'bg-red-950 text-red-300 border border-red-500/50';
                        } else if (plan === 'paid_month') {
                          badgeText = `Pagado 1 mes (${dias}d)`;
                          badgeClass = 'bg-green-950 text-green-300 border border-green-500/40';
                        } else {
                          badgeText = `Prueba (${dias}d)`;
                          badgeClass =
                            dias <= 5
                              ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                              : 'bg-sky-950 text-sky-200 border border-sky-500/40';
                        }
                      }

                      const userTier = getEffectivePlanTier(u, isSelfAdmin);
                      const aiMode = u.aiMode || 'inherit';
                      const aiDays = getAiDaysRemaining(u);
                      let aiBadgeText = 'Admin';
                      let aiBadgeClass = 'bg-emerald-950 text-emerald-300 border border-emerald-500/40';
                      if (!isSelfAdmin) {
                        if (u.aiAccessStatus === 'pending') {
                          aiBadgeText = 'IA Pendiente';
                          aiBadgeClass = 'bg-amber-950 text-amber-300 border border-amber-500/50';
                        } else if (aiMode === 'free') {
                          aiBadgeText = 'IA Gratis';
                          aiBadgeClass = 'bg-sky-950 text-sky-200 border border-sky-500/40';
                        } else if (aiMode === 'blocked') {
                          aiBadgeText = 'IA Quitada';
                          aiBadgeClass = 'bg-red-950 text-red-300 border border-red-500/50';
                        } else if (aiMode === 'paid') {
                          if (aiDays > 0) {
                            aiBadgeText = `IA Pagada (${aiDays}d)`;
                            aiBadgeClass = 'bg-green-950 text-green-300 border border-green-500/40';
                          } else {
                            aiBadgeText = 'IA Vencida';
                            aiBadgeClass = 'bg-red-950 text-red-300 border border-red-500/50';
                          }
                        } else if (userTier === 'ultra') {
                          aiBadgeText = 'Incluida (Ultra)';
                          aiBadgeClass = 'bg-amber-950/80 text-amber-200 border border-amber-400/50';
                        } else if (userTier === 'pro') {
                          aiBadgeText = 'No incl. (Pro)';
                          aiBadgeClass = 'bg-slate-900 text-slate-300 border border-slate-600/45';
                        } else {
                          aiBadgeText = cobroIaGlobal ? 'Plus (Pago extra)' : 'Incluida (Plus)';
                          aiBadgeClass = cobroIaGlobal
                            ? 'bg-amber-950/70 text-amber-200 border border-amber-500/35'
                            : 'bg-sky-950/70 text-sky-200 border border-sky-500/40';
                        }
                      }

                      return (
                        <tr key={u.uid} className="border-t border-[#1b2a21] hover:bg-white/[0.02] align-top">
                          <td className="px-3 py-3">
                            <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                              <span>{u.displayName}</span>
                              {hasUnreadWarn && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 border border-amber-500/45 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
                                  title="Advertencia pendiente de leer"
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  Advertido
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#00e676] break-all">
                              {emails[u.uid] || 'Cargando...'}
                            </div>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            {isSelfAdmin ? (
                              <span className="text-xs text-[#9eb0a6]">—</span>
                            ) : (
                              <div className="flex flex-col gap-1.5">
                                {u.hasReceipt ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleViewReceipt(u, 'app')}
                                    className="min-h-[30px] px-2.5 rounded-lg border border-[#00c853]/50 bg-[#00c853]/15 text-[#00e676] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#00c853]/25 cursor-pointer"
                                  >
                                    <FileImage className="w-3.5 h-3.5" />
                                    Ver comp. App
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-[#9eb0a6]">App: sin adjunto</span>
                                )}
                                {u.aiHasReceipt && (
                                  <button
                                    type="button"
                                    onClick={() => void handleViewReceipt(u, 'ai')}
                                    className="min-h-[30px] px-2.5 rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-amber-500/25 cursor-pointer"
                                  >
                                    <Bot className="w-3.5 h-3.5" />
                                    Ver comp. IA
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-extrabold ${badgeClass}`}>
                              {badgeText}
                            </span>
                            {!isSelfAdmin && (() => {
                              const currentTier = getEffectivePlanTier(u, false);
                              const tierMeta = PLAN_TIERS[currentTier];
                              return (
                                <div className="mt-1.5 space-y-1">
                                  <span
                                    className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-black uppercase ${tierMeta.badgeClass}`}
                                  >
                                    Versión {tierMeta.name}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {(['pro', 'plus', 'ultra'] as PlanTier[]).map((t) => {
                                      const active = currentTier === t;
                                      return (
                                        <button
                                          key={t}
                                          type="button"
                                          disabled={busyUid === u.uid || active}
                                          onClick={() =>
                                            void handleAction(
                                              u.uid,
                                              { type: 'set_tier', tier: t },
                                              `${u.displayName} ahora está en versión ${PLAN_TIERS[t].name}.`
                                            )
                                          }
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase border transition cursor-pointer disabled:cursor-default ${
                                            active
                                              ? t === 'ultra'
                                                ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                                                : t === 'plus'
                                                  ? 'border-sky-400 bg-sky-500/30 text-sky-100'
                                                  : 'border-slate-300 bg-slate-600/50 text-white'
                                              : 'border-[#263d30] bg-white/5 text-[#9eb0a6] hover:text-white hover:bg-white/10'
                                          }`}
                                        >
                                          {t}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}
                            {!isSelfAdmin && status === 'approved' && (
                              <div className="text-[11px] text-[#9eb0a6] mt-1">Vence: {expDate}</div>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${aiBadgeClass}`}>
                              {aiBadgeText}
                            </span>
                            {!isSelfAdmin && (
                              <div className="flex flex-wrap gap-1 mt-1.5 min-w-[165px]">
                                <button
                                  type="button"
                                  disabled={busyUid === u.uid}
                                  onClick={() =>
                                    void handleAction(
                                      u.uid,
                                      { type: 'ai_approve_month' },
                                      'Orven IA activada por 1 mes.'
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-bold hover:bg-amber-500/30 cursor-pointer"
                                >
                                  IA 1 mes
                                </button>
                                <button
                                  type="button"
                                  disabled={busyUid === u.uid}
                                  onClick={() =>
                                    void handleAction(
                                      u.uid,
                                      { type: 'ai_set_free' },
                                      'Orven IA dejada gratis para este usuario.'
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-200 text-[10px] font-bold hover:bg-sky-500/25 cursor-pointer"
                                >
                                  IA gratis
                                </button>
                                <button
                                  type="button"
                                  disabled={busyUid === u.uid}
                                  onClick={() =>
                                    void handleAction(
                                      u.uid,
                                      { type: 'ai_set_blocked' },
                                      'Orven IA quitada a este usuario.'
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-red-500/15 border border-red-500/40 text-red-300 text-[10px] font-bold hover:bg-red-500/25 cursor-pointer"
                                >
                                  Quitar IA
                                </button>
                                {aiMode !== 'inherit' && (
                                  <button
                                    type="button"
                                    disabled={busyUid === u.uid}
                                    onClick={() =>
                                      void handleAction(
                                        u.uid,
                                        { type: 'ai_set_inherit' },
                                        'El usuario ahora sigue el modo global de IA.'
                                      )
                                    }
                                    title="Volver al modo global"
                                    className="px-1.5 py-1 rounded-md bg-white/5 border border-[#1f3328] text-[#9eb0a6] text-[10px] font-bold hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <RotateCcw className="w-2.5 h-2.5" />
                                    Global
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <div className="space-y-1.5 min-w-[130px]">
                              {u.activeDeviceId ? (
                                <div className="text-xs text-slate-200 flex items-center gap-1">
                                  <Smartphone className="w-3 h-3 text-[#00e676]" />
                                  {u.activeDeviceLabel || 'Activo'}
                                </div>
                              ) : (
                                <span className="text-xs text-[#9eb0a6] block">Libre</span>
                              )}
                              {!isSelfAdmin && (
                                <button
                                  type="button"
                                  disabled={busyUid === u.uid}
                                  onClick={() =>
                                    void handleAction(
                                      u.uid,
                                      { type: 'release_device' },
                                      'Dispositivo liberado y sesión cerrada remotamente.'
                                    )
                                  }
                                  className="px-2 py-1 rounded-md border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-[10px] font-extrabold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <LogOut className="w-3 h-3" />
                                  {u.activeDeviceId ? 'Liberar y salir' : 'Forzar cierre'}
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-3">
                            {!isSelfAdmin && (
                              <div className="flex flex-col gap-1.5 min-w-[215px]">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={1}
                                    max={90}
                                    value={trialInputs[u.uid] ?? String(u.trialDays || 15)}
                                    onChange={(e) =>
                                      setTrialInputs((prev) => ({ ...prev, [u.uid]: e.target.value }))
                                    }
                                    className="w-16 min-h-[32px] rounded-lg border border-[#263d30] bg-[#0a100c] px-2 text-xs text-white"
                                    aria-label="Días de prueba"
                                  />
                                  <button
                                    type="button"
                                    disabled={busyUid === u.uid}
                                    onClick={() =>
                                      void handleAction(
                                        u.uid,
                                        {
                                          type: 'approve_trial',
                                          days: Number(trialInputs[u.uid] ?? (u.trialDays || 15)),
                                        },
                                        'Cuenta autorizada en modo prueba.'
                                      )
                                    }
                                    className="flex-1 min-h-[32px] px-2 rounded-lg border border-sky-500/40 bg-sky-500/15 text-sky-200 text-xs font-bold inline-flex items-center justify-center gap-1 hover:bg-sky-500/25 cursor-pointer"
                                  >
                                    <Clock className="w-3 h-3" />
                                    Dar prueba
                                  </button>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyUid === u.uid}
                                    onClick={() =>
                                      void handleAction(
                                        u.uid,
                                        { type: 'approve_month' },
                                        'Autorizado por 1 mes (pagado).'
                                      )
                                    }
                                    className="flex-1 min-h-[32px] px-2 rounded-lg bg-[#00c853] hover:bg-[#009624] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    Pago 1 mes
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyUid === u.uid}
                                    onClick={() =>
                                      void handleAction(
                                        u.uid,
                                        { type: 'block' },
                                        'Cuenta bloqueada y sesión cerrada.'
                                      )
                                    }
                                    className="min-h-[32px] px-2.5 rounded-lg border border-red-500/40 bg-red-500/15 text-red-300 text-xs font-bold inline-flex items-center justify-center gap-1 hover:bg-red-500/25 cursor-pointer"
                                  >
                                    <Ban className="w-3 h-3" />
                                    Bloquear
                                  </button>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyUid === u.uid}
                                    onClick={() =>
                                      openWarningModal(u.uid, u.displayName, u.adminWarningText || '')
                                    }
                                    className="flex-1 min-h-[30px] px-2 rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1 hover:bg-amber-500/25 cursor-pointer"
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                    Advertir
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyUid === u.uid}
                                    onClick={() =>
                                      setDeleteTarget({
                                        uid: u.uid,
                                        displayName: u.displayName,
                                        email: emails[u.uid] || '',
                                      })
                                    }
                                    className="min-h-[30px] px-2.5 rounded-lg border border-red-700/60 bg-red-950/60 text-red-200 text-xs font-bold inline-flex items-center justify-center gap-1 hover:bg-red-900/60 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Eliminar
                                  </button>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'training' && <AiTrainingPanel onToast={onToast} />}

      {tab === 'activity' && (
        <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-400" />
                Actividad y Detección de Conductas Sospechosas
              </h2>
              <p className="text-xs text-[#9eb0a6]">
                Revisa inicios de sesión, consultas a Orven IA, intentos sin permiso, reinicios, compras y más.
                Puedes advertir, quitar IA o bloquear al instante desde cada fila.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadLogs()}
              disabled={loadingLogs}
              className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLogFilterMode('all')}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                logFilterMode === 'all'
                  ? 'border-[#00c853] bg-[#00c853]/20 text-[#00e676]'
                  : 'border-[#1f3328] bg-white/5 text-[#9eb0a6]'
              }`}
            >
              Todas ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setLogFilterMode('suspicious')}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${
                logFilterMode === 'suspicious'
                  ? 'border-red-500 bg-red-500/20 text-red-200'
                  : 'border-[#1f3328] bg-white/5 text-[#9eb0a6]'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Solo sospechosas ({suspiciousCount})
            </button>
            <select
              value={logUserFilter}
              onChange={(e) => setLogUserFilter(e.target.value)}
              className="min-h-[34px] rounded-lg border border-[#1f3328] bg-[#070c09] px-2.5 text-xs font-bold text-slate-200"
              aria-label="Filtrar por usuario"
            >
              <option value="all">Todos los usuarios</option>
              {users
                .filter((u) => u.uid !== currentAdminUid && u.role !== 'admin')
                .map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName}
                  </option>
                ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#1f3328]">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#00c853]/15 text-[#00e676] text-[11px] uppercase">
                  <th className="px-3 py-2.5 text-left font-extrabold">Fecha</th>
                  <th className="px-3 py-2.5 text-left font-extrabold">Usuario</th>
                  <th className="px-3 py-2.5 text-left font-extrabold">Acción y Detalle</th>
                  <th className="px-3 py-2.5 text-left font-extrabold">Equipo</th>
                  <th className="px-3 py-2.5 text-left font-extrabold">Control rápido</th>
                </tr>
              </thead>
              <tbody>
                {loadingLogs ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-[#9eb0a6]">
                      Cargando actividad...
                    </td>
                  </tr>
                ) : filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-[#9eb0a6]">
                      No hay registros para este filtro todavía.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => {
                    const isSelf = log.uid === currentAdminUid;
                    const ts = log.createdAt?.toDate?.();
                    return (
                      <tr
                        key={log.id}
                        className={`border-t border-[#1b2a21] align-top ${
                          log.suspicious ? 'bg-red-950/25' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-[#9eb0a6]">
                          {ts ? ts.toLocaleString('es-ES') : 'Ahora'}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-white">{log.displayName}</div>
                          {emails[log.uid] && (
                            <div className="text-[11px] text-[#00e676] break-all">
                              {emails[log.uid]}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-100">
                              {ACTION_LABELS[log.action] || log.action}
                            </span>
                            {log.suspicious && (
                              <span className="rounded bg-red-500/25 border border-red-500/50 px-1.5 py-0.5 text-[10px] font-extrabold text-red-200 inline-flex items-center gap-0.5">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                Sospechosa
                              </span>
                            )}
                          </div>
                          {log.detail && (
                            <div className="text-[11px] text-[#9eb0a6] mt-0.5 break-words">
                              {log.detail}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-300 whitespace-nowrap">
                          {log.deviceLabel || '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex flex-wrap gap-1">
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openWarningModal(log.uid, log.displayName)}
                                  className="px-2 py-1 rounded-md border border-amber-500/45 bg-amber-500/15 text-amber-200 text-[10px] font-bold hover:bg-amber-500/25 cursor-pointer"
                                >
                                  Advertir
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      log.uid,
                                      { type: 'ai_set_blocked' },
                                      `Orven IA quitada a ${log.displayName}.`
                                    )
                                  }
                                  className="px-2 py-1 rounded-md border border-red-500/40 bg-red-500/15 text-red-200 text-[10px] font-bold hover:bg-red-500/25 cursor-pointer"
                                >
                                  Quitar IA
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(
                                      log.uid,
                                      { type: 'block' },
                                      `Cuenta de ${log.displayName} bloqueada y cerrada.`
                                    )
                                  }
                                  className="px-2 py-1 rounded-md bg-red-600/80 hover:bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Bloquear
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteLog(log.id)}
                              title="Eliminar registro"
                              className="p-1 rounded-md border border-[#1f3328] text-[#9eb0a6] hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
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
      )}

      {/* Receipt preview modal */}
      {receiptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptModal(null);
          }}
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-[22px] border border-[#00c853]/35 bg-[#0d1410] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-black text-white">{receiptModal.title}</h3>
                <p className="text-xs text-[#00e676]">
                  {receiptModal.displayName} · {receiptModal.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-2 rounded-xl border border-[#1f3328] text-[#9eb0a6] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {receiptModal.loading ? (
              <p className="text-sm text-[#9eb0a6] py-6 text-center">Cargando comprobante...</p>
            ) : !receiptModal.receipt ? (
              <p className="text-sm text-[#9eb0a6] py-6 text-center">
                No se encontró ningún comprobante adjunto.
              </p>
            ) : (
              <div className="space-y-3">
                {receiptModal.receipt.receiptData && (
                  <div className="rounded-xl overflow-hidden border border-[#1f3328] bg-black/50 p-1">
                    <img
                      src={receiptModal.receipt.receiptData}
                      alt={receiptModal.receipt.fileName}
                      className="w-full max-h-[380px] object-contain rounded-lg"
                    />
                  </div>
                )}
                <div className="rounded-xl border border-[#1f3328] bg-white/[0.02] p-3 text-xs space-y-1">
                  <div>
                    <strong className="text-slate-300">Archivo:</strong>{' '}
                    <span className="text-white">{receiptModal.receipt.fileName}</span>
                  </div>
                  {receiptModal.receipt.note && (
                    <div>
                      <strong className="text-slate-300">Referencia / nota:</strong>{' '}
                      <span className="text-white">{receiptModal.receipt.note}</span>
                    </div>
                  )}
                  {receiptModal.receipt.submittedAt && (
                    <div>
                      <strong className="text-slate-300">Enviado:</strong>{' '}
                      <span className="text-white">
                        {receiptModal.receipt.submittedAt.toDate().toLocaleString('es-ES')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Warning Composer Modal */}
      {warningModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sendingWarning) setWarningModal(null);
          }}
        >
          <form
            onSubmit={(e) => void handleSendWarning(e)}
            className="w-full max-w-md rounded-[22px] border border-amber-500/45 bg-[#12110b] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  Enviar advertencia en vivo
                </h3>
                <p className="text-xs text-[#9eb0a6]">Para: {warningModal.displayName}</p>
              </div>
              <button
                type="button"
                disabled={sendingWarning}
                onClick={() => setWarningModal(null)}
                className="p-1.5 rounded-lg border border-amber-900/50 text-amber-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WARNING_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setWarningSeverity(p.severity);
                    setWarningText(p.text);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[#2d3326] bg-white/5 hover:bg-amber-500/15 text-[11px] font-bold text-slate-200 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Nivel</label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'info' as WarningSeverity, label: 'Aviso' },
                  { id: 'warning' as WarningSeverity, label: 'Advertencia' },
                  { id: 'urgent' as WarningSeverity, label: 'Urgente' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWarningSeverity(opt.id)}
                    className={`min-h-[34px] rounded-lg border text-xs font-bold cursor-pointer ${
                      warningSeverity === opt.id
                        ? opt.id === 'urgent'
                          ? 'border-red-500 bg-red-500/25 text-red-200'
                          : opt.id === 'warning'
                            ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                            : 'border-sky-400 bg-sky-500/25 text-sky-200'
                        : 'border-[#263d30] bg-white/5 text-[#9eb0a6]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Mensaje</label>
              <textarea
                rows={3}
                maxLength={400}
                value={warningText}
                onChange={(e) => setWarningText(e.target.value)}
                placeholder="Escribe la advertencia que aparecerá en la pantalla del usuario..."
                className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-sm text-white resize-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 justify-between items-center pt-1">
              {warningModal.existingText ? (
                <button
                  type="button"
                  disabled={sendingWarning}
                  onClick={() => void handleClearWarning()}
                  className="min-h-[38px] px-3 rounded-xl border border-[#2a2a2a] bg-white/5 text-slate-300 text-xs font-bold hover:text-white cursor-pointer"
                >
                  Quitar advertencia
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={sendingWarning}
                  onClick={() => setWarningModal(null)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#2a2a2a] bg-white/5 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sendingWarning}
                  className="min-h-[38px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingWarning ? 'Enviando...' : 'Enviar advertencia'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Revoke AI Confirmation Modal */}
      {bulkRevokeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !bulkRevoking) setBulkRevokeOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-[22px] border border-red-500/45 bg-[#120c0c] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-red-300 font-black text-base">
                <Ban className="w-5 h-5" />
                Quitar Orven IA a impagos
              </div>
              <button
                type="button"
                disabled={bulkRevoking}
                onClick={() => setBulkRevokeOpen(false)}
                className="p-1.5 rounded-lg border border-red-900/60 text-red-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              Se bloqueará <strong>Orven IA</strong> de inmediato a{' '}
              <strong>{unpaidAiUsers.length} cuenta(s)</strong> que no tienen pago activo ni permiso{' '}
              <em>IA gratis</em>, y se activará el modo de cobro global de IA.
            </p>
            {unpaidAiUsers.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-xl border border-red-900/45 bg-black/35 p-2.5 text-xs space-y-1">
                {unpaidAiUsers.map((u) => (
                  <div key={u.uid} className="text-slate-200 flex items-center justify-between gap-2">
                    <span className="font-bold truncate">{u.displayName}</span>
                    <span className="text-[11px] text-red-300 truncate">{emails[u.uid] || ''}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                disabled={bulkRevoking}
                onClick={() => setBulkRevokeOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-[#2a2a2a] bg-white/5 text-slate-200 text-xs font-bold hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={bulkRevoking}
                onClick={() => void handleBulkRevokeAi()}
                className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Ban className="w-3.5 h-3.5" />
                {bulkRevoking ? 'Aplicando...' : 'Sí, quitar IA'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete account confirmation modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingUid) setDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-sm rounded-[22px] border border-red-500/45 bg-[#120c0c] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-red-300 font-black text-base">
                <Trash2 className="w-5 h-5" />
                Eliminar cuenta
              </div>
              <button
                type="button"
                disabled={Boolean(deletingUid)}
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg border border-red-900/60 text-red-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              ¿Seguro que deseas eliminar la cuenta de{' '}
              <strong className="text-white">{deleteTarget.displayName}</strong>{' '}
              <span className="text-red-300">({deleteTarget.email})</span>? Se borrará su perfil y
              comprobantes, y si tiene la sesión abierta se cerrará automáticamente.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                disabled={Boolean(deletingUid)}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[#2a2a2a] bg-white/5 text-slate-200 text-xs font-bold hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(deletingUid)}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingUid ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
