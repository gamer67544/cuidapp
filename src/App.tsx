import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Crown,
  FileSpreadsheet,
  FileText,
  LogOut,
  Scale,
  ShoppingCart,
  TrendingDown,
  Bot,
  Mail,
  MessageCircle,
  MapPin,
  Ear,
  X,
  AlertTriangle,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  ADMIN_EMAIL,
  type ActivityAction,
  type AiTrainingConfig,
  type AiTrainingExample,
  type AppPricingSettings,
  type BackupPayload,
  type CarritoItem,
  type Categoria,
  type ChatMessage,
  type Compra,
  type GastoGeneral,
  type ListaTiendaItem,
  type Moneda,
  type OrvenAction,
  type Producto,
  type SectionId,
  type Unidad,
  type Urgencia,
  type UserProfile,
} from './types';
import {
  acknowledgeAdminWarning,
  addCarritoItem,
  addChatMessage,
  addCompra,
  addGastoGeneral,
  addListaItem,
  addMultipleListaItems,
  addProducto,
  buildTrainingPromptText,
  claimActiveDevice,
  deleteCarritoItem,
  deleteCompra,
  deleteGastoGeneral,
  deleteListaItem,
  deleteProducto,
  ensurePrivateEmailSaved,
  ensureUserProfileAndSeed,
  finalizarCarritoDb,
  getUserPrivateInfo,
  importBackupToFirestore,
  listAiTrainingExamples,
  logUserActivity,
  releaseActiveDevice,
  resetAllUserData,
  saveSosSettings,
  submitAiPaymentReceipt,
  submitPaymentReceipt,
  toggleListaItem,
  updateUserBudgetConfig,
  vaciarCarritoDb,
} from './services/cuidappDb';
import {
  ahora,
  buildMailtoHref,
  buildWhatsAppHref,
  exportComprasCsv,
  fmtMoney,
  getDiasRestantesPrueba,
  getOrCreateDeviceId,
} from './utils/format';
import { evaluateAiAccess, getEffectivePlanTier, getTierPrice, PLAN_TIERS } from './utils/plans';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { AccessRequestScreen } from './components/AccessRequestScreen';
import { SplashMenu } from './components/SplashMenu';
import { BudgetStrip } from './components/BudgetStrip';
import { AnalisisSection } from './components/sections/AnalisisSection';
import { GeneralSection } from './components/sections/GeneralSection';
import { ComprasSection } from './components/sections/ComprasSection';
import { CompararSection } from './components/sections/CompararSection';
import { OrvenIASection } from './components/sections/OrvenIASection';
import { PresupuestoSection } from './components/sections/PresupuestoSection';
import { ServiciosSection } from './components/sections/ServiciosSection';
import { AdminSection } from './components/sections/AdminSection';
import { PdfModal } from './components/modals/PdfModal';
import { ProductoModal } from './components/modals/ProductoModal';
import { ConfirmResetModal } from './components/modals/ConfirmResetModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AutoUpdateBanner } from './components/AutoUpdateBanner';
import { OrvenMascot } from './components/OrvenMascot';
import { useOrvenWakeWord } from './hooks/useOrvenWakeWord';
import {
  clearOfflineQueue,
  enqueueOfflineAction,
  getOfflineQueue,
  loadOfflineSnapshot,
  runLocalOrvenEngine,
  saveOfflineSnapshot,
} from './utils/orvenOffline';

function sortByCreatedDesc<T extends { createdAt: { toMillis: () => number } | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
}

function sortByCreatedAsc<T extends { createdAt: { toMillis: () => number } | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
}

function CuidappMain() {
  const myDeviceId = useMemo(() => getOrCreateDeviceId(), []);
  const explicitLoginRef = useRef(false);
  const kickingRef = useRef(false);
  const sessionForceLogoutBaselineRef = useRef(0);
  const previousActiveDeviceRef = useRef('');
  const orvenRecentTsRef = useRef<number[]>([]);
  const lastLoggedSectionRef = useRef<{ sec: string; at: number }>({ sec: '', at: 0 });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [pricing, setPricing] = useState<AppPricingSettings | null>(null);
  const [aiTraining, setAiTraining] = useState<AiTrainingConfig | null>(null);
  const [aiExamples, setAiExamples] = useState<AiTrainingExample[]>([]);
  const [sosTelefonos, setSosTelefonos] = useState<string[]>([]);
  const [sosEmails, setSosEmails] = useState<string[]>([]);
  const [sosMensaje, setSosMensaje] = useState<string>('');
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [compras, setCompras] = useState<Compra[]>([]);
  const [gastosGenerales, setGastosGenerales] = useState<GastoGeneral[]>([]);
  const [listaTienda, setListaTienda] = useState<ListaTiendaItem[]>([]);
  const [carrito, setCarrito] = useState<CarritoItem[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);

  const [showSplash, setShowSplash] = useState(true);
  const [section, setSection] = useState<SectionId>('analisis');
  const [focusCompraTrigger, setFocusCompraTrigger] = useState(0);

  const [pdfOpen, setPdfOpen] = useState(false);
  const [productoModalOpen, setProductoModalOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [notfallOpen, setNotfallOpen] = useState(false);
  const [notfallEmailTo, setNotfallEmailTo] = useState('');
  const [notfallSubject, setNotfallSubject] = useState('Aviso desde Cuidapp — NOTFALL');
  const [notfallBody, setNotfallBody] = useState('');
  const [notfallGpsStatus, setNotfallGpsStatus] = useState<string | null>(null);
  const [notfallCoords, setNotfallCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [notfallSentPhones, setNotfallSentPhones] = useState<Record<string, boolean>>({});
  const [notfallPhonesDraft, setNotfallPhonesDraft] = useState('');

  const [toast, setToast] = useState<string | null>(null);

  const [wakeWordEnabled, setWakeWordEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cuidapp_orven_wakeword_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [orvenVoiceBusy, setOrvenVoiceBusy] = useState(false);
  const [wakeTrigger, setWakeTrigger] = useState<{ id: number; command: string } | null>(null);

  // Offline mode (auto-detected + manual toggle)
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [manualOffline, setManualOffline] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cuidapp_manual_offline_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineChat, setOfflineChat] = useState<ChatMessage[]>([]);
  const [orvenModel, setOrvenModel] = useState<'march' | 'march_plus'>(() => {
    try {
      return localStorage.getItem('cuidapp_orven_model_v1') === 'march_plus'
        ? 'march_plus'
        : 'march';
    } catch {
      return 'march';
    }
  });
  const syncingOfflineRef = useRef(false);
  const effectiveOffline = manualOffline || !isOnline;

  const handleChangeOrvenModel = useCallback(
    (next: 'march' | 'march_plus') => {
      setOrvenModel(next);
      try {
        localStorage.setItem('cuidapp_orven_model_v1', next);
      } catch {
        // ignore
      }
      setToast(
        next === 'march_plus'
          ? 'Modelo cambiado a March-0.01 Plus (análisis avanzado).'
          : 'Modelo cambiado a March-0.01 (rápido).'
      );
      setTimeout(() => {
        setToast((prev) =>
          prev ===
          (next === 'march_plus'
            ? 'Modelo cambiado a March-0.01 Plus (análisis avanzado).'
            : 'Modelo cambiado a March-0.01 (rápido).')
            ? null
            : prev
        );
      }, 2400);
    },
    []
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const handleToggleOffline = useCallback(() => {
    setManualOffline((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cuidapp_manual_offline_v1', String(next));
      } catch {
        // ignore
      }
      showToast(
        next
          ? 'Modo sin internet activado: Orven funciona localmente.'
          : 'Modo en línea activado: sincronizando cambios...'
      );
      return next;
    });
  }, [showToast]);

  const handleToggleWakeWord = useCallback(() => {
    setWakeWordEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cuidapp_orven_wakeword_v1', String(next));
      } catch {
        // ignore
      }
      showToast(
        next
          ? '«Oye Orven» activado: di "Orven" para llamarla (mientras la app está abierta).'
          : '«Oye Orven» desactivado.'
      );
      return next;
    });
  }, [showToast]);

  const handleWakeDetected = useCallback((command: string) => {
    setShowSplash(false);
    setSection('comidas');
    setWakeTrigger({ id: Date.now(), command });
  }, []);

  const handleWakePermissionDenied = useCallback(() => {
    setWakeWordEnabled(false);
    try {
      localStorage.setItem('cuidapp_orven_wakeword_v1', 'false');
    } catch {
      // ignore
    }
    showToast('Permite el micrófono en el navegador para usar «Oye Orven».');
  }, [showToast]);

  const handleWakeUnsupported = useCallback(() => {
    setWakeWordEnabled(false);
    showToast('Tu navegador no admite activación continua por voz.');
  }, [showToast]);

  const handleWakeTriggerHandled = useCallback(() => {
    setWakeTrigger(null);
  }, []);

  const isAdmin = useMemo(() => {
    if (!user || !user.emailVerified) return false;
    return (
      (user.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
      profile?.role === 'admin'
    );
  }, [user, profile?.role]);

  const effectiveTier = useMemo(
    () => getEffectivePlanTier(profile, isAdmin),
    [profile, isAdmin]
  );

  const canReceiveUpdates = Boolean(
    isAdmin || (profile && (effectiveTier === 'plus' || effectiveTier === 'ultra'))
  );

  const aiAccessInfo = useMemo(
    () => evaluateAiAccess(profile, isAdmin, pricing),
    [profile, isAdmin, pricing]
  );

  const canUseOrvenIA = aiAccessInfo.allowed;

  const { active: wakeWordActive, wakeLockActive } = useOrvenWakeWord({
    enabled: Boolean(user && profile && wakeWordEnabled && canUseOrvenIA),
    paused: Boolean(
      !canUseOrvenIA || orvenVoiceBusy || notfallOpen || resetOpen || productoModalOpen || pdfOpen
    ),
    onWake: handleWakeDetected,
    onPermissionDenied: handleWakePermissionDenied,
    onUnsupported: handleWakeUnsupported,
  });

  const loadUserProfile = useCallback(
    async (nextUser: User) => {
      if (!nextUser.emailVerified) {
        setAuthError('Tu correo de Google debe estar verificado para continuar.');
        setAuthReady(true);
        return;
      }

      setLoadingProfile(true);
      setAuthError(null);
      try {
        let ensured = await ensureUserProfileAndSeed(nextUser);
        try {
          await ensurePrivateEmailSaved(nextUser.uid, nextUser.email || '');
        } catch (emailErr) {
          console.warn('ensurePrivateEmailSaved warning:', emailErr);
        }

        const isAdminAccount =
          (nextUser.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
          ensured.role === 'admin';
        const loginTsKey = `cuidapp_login_ts_${nextUser.uid}`;
        const lastLoginTs = Number(
          (() => {
            try {
              return localStorage.getItem(loginTsKey) || '0';
            } catch {
              return '0';
            }
          })()
        );
        const remoteForceMs = ensured.forceLogoutAt?.toMillis?.() ?? 0;

        // If user reopened app (NOT explicit fresh sign-in) after admin released/forced logout while closed
        if (
          !isAdminAccount &&
          !explicitLoginRef.current &&
          ((remoteForceMs > 0 && lastLoginTs > 0 && remoteForceMs > lastLoginTs) ||
            (!ensured.activeDeviceId && lastLoginTs > 0))
        ) {
          kickingRef.current = true;
          setAuthError(
            ensured.accessStatus === 'blocked'
              ? 'Tu cuenta fue bloqueada por el administrador y se cerró tu sesión.'
              : 'El administrador liberó tu dispositivo y cerró tu sesión automáticamente.'
          );
          try {
            localStorage.removeItem(loginTsKey);
          } catch {
            // ignore
          }
          void logUserActivity(
            nextUser.uid,
            ensured.displayName,
            'forced_logout',
            'Sesión cerrada al reabrir tras liberar dispositivo',
            false
          );
          void signOut(auth);
          return;
        }

        // Single-device claim: if user explicitly clicked login OR first-ever sign-in with no active device
        if (!isAdminAccount && (explicitLoginRef.current || !ensured.activeDeviceId)) {
          try {
            await claimActiveDevice(nextUser.uid, myDeviceId);
            ensured = { ...ensured, activeDeviceId: myDeviceId };
            try {
              localStorage.setItem(loginTsKey, String(Date.now()));
            } catch {
              // ignore
            }
            if (explicitLoginRef.current) {
              void logUserActivity(
                nextUser.uid,
                ensured.displayName,
                'login',
                'Inicio de sesión en dispositivo autorizado',
                false
              );
            }
          } catch (devErr) {
            console.warn('claimActiveDevice warning:', devErr);
          }
        }
        explicitLoginRef.current = false;

        sessionForceLogoutBaselineRef.current = remoteForceMs;
        previousActiveDeviceRef.current = ensured.activeDeviceId || '';
        setProfile(ensured);
        try {
          const priv = await getUserPrivateInfo(nextUser.uid);
          setSosTelefonos(priv?.sosTelefonos || []);
          setSosEmails(priv?.sosEmails || []);
          setSosMensaje(priv?.sosMensaje || '');
        } catch (privErr) {
          console.warn('getUserPrivateInfo warning:', privErr);
        }
      } catch (err) {
        console.error('Profile load error:', err);
        const raw = err instanceof Error ? err.message : String(err);
        let detail = raw;
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed?.error) detail = parsed.error;
        } catch {
          // keep raw
        }
        if (detail.toLowerCase().includes('quota')) {
          setAuthError('Se alcanzó el límite diario gratuito de Firebase Firestore. Se restablece a medianoche.');
        } else if (detail.toLowerCase().includes('offline') || detail.toLowerCase().includes('unavailable')) {
          setAuthError('No se pudo conectar con Firebase Firestore (sin conexión o red bloqueada). Pulsa Reintentar.');
        } else if (detail.toLowerCase().includes('permission')) {
          setAuthError('Permisos insuficientes en Firestore para leer/crear tu perfil. Verifica tus reglas y sesión.');
        } else {
          setAuthError(`Error al inicializar tu cuenta en Firebase: ${detail}`);
        }
      } finally {
        setLoadingProfile(false);
        setAuthReady(true);
      }
    },
    [myDeviceId]
  );

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!kickingRef.current) {
        setAuthError(null);
      }

      if (!nextUser) {
        setProfile(null);
        setPricing(null);
        setAiTraining(null);
        setAiExamples([]);
        sessionForceLogoutBaselineRef.current = 0;
        previousActiveDeviceRef.current = '';
        setSosTelefonos([]);
        setSosEmails([]);
        setSosMensaje('');
        setProductos([]);
        setCompras([]);
        setGastosGenerales([]);
        setListaTienda([]);
        setCarrito([]);
        setChat([]);
        setShowSplash(true);
        setAuthReady(true);
        kickingRef.current = false;
        return;
      }

      await loadUserProfile(nextUser);
    });
    return unsub;
  }, [loadUserProfile]);

  const accessStatus = useMemo(() => {
    if (!profile) return 'pending' as const;
    if (isAdmin) return 'approved' as const;
    return profile.accessStatus || 'approved';
  }, [profile, isAdmin]);

  const diasRestantes = useMemo(() => {
    if (!profile) return 999;
    return getDiasRestantesPrueba(profile, isAdmin);
  }, [profile, isAdmin]);

  const isPlanExpired = useMemo(() => {
    if (!profile || isAdmin) return false;
    if (accessStatus !== 'approved') return false;
    return diasRestantes <= 0;
  }, [profile, isAdmin, accessStatus, diasRestantes]);

  const uid = user?.uid;

  // Live listener on global pricing & AI billing config (settings/app)
  useEffect(() => {
    if (!authReady || !uid || !user?.emailVerified) return;
    const unsubPricing = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (snap.exists()) {
          setPricing(snap.data() as AppPricingSettings);
        } else {
          setPricing(null);
        }
      },
      (err) => {
        console.warn('settings/app snapshot warning:', err);
      }
    );
    return unsubPricing;
  }, [authReady, uid, user?.emailVerified]);

  // Live listener on users/{uid} (only after loadUserProfile completes so explicit login claims the device before kick checks run)
  useEffect(() => {
    if (!authReady || loadingProfile || !uid || !user?.emailVerified || !profile) return;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) {
          if (!isAdmin && !kickingRef.current) {
            kickingRef.current = true;
            setAuthError('Tu cuenta fue eliminada por el administrador.');
            void signOut(auth);
          }
          return;
        }
        const data = snap.data() as UserProfile;
        setProfile(data);

        const isAdminNow =
          (user.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() || data.role === 'admin';
        const forceLogoutMs = data.forceLogoutAt?.toMillis?.() ?? 0;
        const wasForcedOut =
          forceLogoutMs > 0 && forceLogoutMs > sessionForceLogoutBaselineRef.current;
        const wasReleasedHere =
          previousActiveDeviceRef.current === myDeviceId && !data.activeDeviceId;
        previousActiveDeviceRef.current = data.activeDeviceId || '';

        if (!isAdminNow && !explicitLoginRef.current && !kickingRef.current) {
          if (wasForcedOut || wasReleasedHere) {
            kickingRef.current = true;
            try {
              localStorage.removeItem(`cuidapp_login_ts_${uid}`);
            } catch {
              // ignore
            }
            void logUserActivity(
              uid,
              data.displayName,
              'forced_logout',
              data.accessStatus === 'blocked'
                ? 'Sesión cerrada por bloqueo del admin'
                : 'Sesión cerrada automáticamente por liberar dispositivo',
              data.accessStatus === 'blocked'
            );
            setAuthError(
              data.accessStatus === 'blocked'
                ? 'Tu cuenta fue bloqueada por el administrador y se cerró tu sesión.'
                : 'El administrador liberó tu dispositivo y cerró tu sesión automáticamente.'
            );
            void signOut(auth);
            return;
          }
          if (data.activeDeviceId && data.activeDeviceId !== myDeviceId) {
            kickingRef.current = true;
            try {
              localStorage.removeItem(`cuidapp_login_ts_${uid}`);
            } catch {
              // ignore
            }
            void logUserActivity(
              uid,
              data.displayName,
              'device_conflict',
              `Cuenta abierta simultáneamente en: ${data.activeDeviceLabel || 'otro equipo'}`,
              true
            );
            setAuthError(
              `Tu sesión se cerró porque tu cuenta se abrió en otro dispositivo (${data.activeDeviceLabel || 'otro equipo'}).`
            );
            void signOut(auth);
          }
        }
      },
      (error) => {
        console.error('Profile snapshot error:', error);
      }
    );

    return unsubProfile;
  }, [authReady, loadingProfile, uid, user?.email, user?.emailVerified, profile?.uid, isAdmin, myDeviceId]);

  const canAccessApp = Boolean(
    authReady &&
      uid &&
      user?.emailVerified &&
      profile &&
      (isAdmin || (accessStatus === 'approved' && !isPlanExpired))
  );

  // Live listeners for user data collections (only when authorized!)
  useEffect(() => {
    if (!canAccessApp || !uid) return;

    const unsubProductos = onSnapshot(
      query(collection(db, 'users', uid, 'productos'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Producto);
        setProductos(sortByCreatedDesc(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/productos`);
      }
    );

    const unsubCompras = onSnapshot(
      query(collection(db, 'users', uid, 'compras'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Compra);
        setCompras(sortByCreatedDesc(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/compras`);
      }
    );

    const unsubGastos = onSnapshot(
      query(collection(db, 'users', uid, 'gastosGenerales'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as GastoGeneral);
        setGastosGenerales(sortByCreatedDesc(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/gastosGenerales`);
      }
    );

    const unsubLista = onSnapshot(
      query(collection(db, 'users', uid, 'listaTienda'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ListaTiendaItem);
        setListaTienda(sortByCreatedDesc(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/listaTienda`);
      }
    );

    const unsubCarrito = onSnapshot(
      query(collection(db, 'users', uid, 'carrito'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CarritoItem);
        setCarrito(sortByCreatedDesc(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/carrito`);
      }
    );

    const unsubChat = onSnapshot(
      query(collection(db, 'users', uid, 'chat'), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ChatMessage);
        setChat(sortByCreatedAsc(rows));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}/chat`);
      }
    );

    return () => {
      unsubProductos();
      unsubCompras();
      unsubGastos();
      unsubLista();
      unsubCarrito();
      unsubChat();
    };
  }, [canAccessApp, uid]);

  // Live listener for admin AI training config (settings/ai_training)
  useEffect(() => {
    if (!canAccessApp || !uid) return;
    const unsubTraining = onSnapshot(
      doc(db, 'settings', 'ai_training'),
      (snap) => {
        if (snap.exists()) {
          setAiTraining(snap.data() as AiTrainingConfig);
        } else {
          setAiTraining(null);
        }
      },
      (err) => {
        console.warn('settings/ai_training snapshot warning:', err);
      }
    );
    return unsubTraining;
  }, [canAccessApp, uid]);

  // Refresh trained Q&A examples when entering Orven IA or when admin updates training
  const aiTrainingUpdatedMs = aiTraining?.updatedAt?.toMillis?.() ?? 0;
  const isOrvenView = section === 'comidas';
  useEffect(() => {
    if (!canAccessApp || !uid) return;
    let active = true;
    void listAiTrainingExamples(60).then((rows) => {
      if (active) setAiExamples(rows);
    });
    return () => {
      active = false;
    };
  }, [canAccessApp, uid, isOrvenView, aiTrainingUpdatedMs]);

  const trainingPrompt = useMemo(
    () => buildTrainingPromptText(aiTraining, aiExamples),
    [aiTraining, aiExamples]
  );

  // Save compact offline snapshot continuously so Orven works 100% without internet
  useEffect(() => {
    if (!uid || !profile) return;
    saveOfflineSnapshot(uid, {
      updatedAt: Date.now(),
      moneda: profile.moneda,
      presupuesto: Number(profile.presupuesto || 0),
      deuda: Number(profile.deuda || 0),
      semanas: profile.semanas || [0, 0, 0, 0],
      semanaActiva: profile.semanaActiva || 0,
      displayName: profile.displayName || '',
      productos: productos.slice(0, 80).map((p) => ({
        nombre: p.nombre,
        categoria: p.categoria,
        unidad: p.unidad,
        precio: p.precio,
      })),
      compras: compras.slice(0, 120).map((c) => ({
        producto: c.producto,
        total: c.total,
        categoria: c.categoria,
        fecha: c.fecha,
      })),
      gastosGenerales: gastosGenerales.slice(0, 80).map((g) => ({
        detalle: g.detalle,
        total: g.total,
        urgencia: g.urgencia,
      })),
      listaTienda: listaTienda.slice(0, 100).map((i) => ({
        nombre: i.nombre,
        tengo: i.tengo,
      })),
      carrito: carrito.slice(0, 50).map((i) => ({
        producto: i.producto,
        cantidad: i.cantidad,
        unidad: i.unidad,
        total: i.total,
      })),
      aiExamples: aiExamples.slice(0, 40).map((e) => ({
        categoria: e.categoria,
        pregunta: e.pregunta,
        respuesta: e.respuesta,
        enabled: e.enabled,
      })),
    });
    setPendingSyncCount(getOfflineQueue(uid).length);
  }, [uid, profile, productos, compras, gastosGenerales, listaTienda, carrito, aiExamples]);

  const allChatMessages = useMemo(
    () => (offlineChat.length ? [...chat, ...offlineChat] : chat),
    [chat, offlineChat]
  );

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    kickingRef.current = false;
    explicitLoginRef.current = true;
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Sesión iniciada correctamente.');
    } catch (err) {
      explicitLoginRef.current = false;
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError('Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes o abre la app en una pestaña nueva.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('Este dominio no está autorizado en Firebase Authentication. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains.');
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError('El inicio de sesión con Google no está habilitado en Firebase Console.');
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Error de red al conectar con Google/Firebase. Verifica tu conexión.');
      } else {
        setAuthError(`No se pudo iniciar sesión con Google (${code || 'error desconocido'}).`);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    // Clear local device tracking before releasing so we don't trigger the admin-kick notice on self-logout
    kickingRef.current = true;
    previousActiveDeviceRef.current = '';
    if (uid && !isAdmin) {
      try {
        localStorage.removeItem(`cuidapp_login_ts_${uid}`);
      } catch {
        // ignore
      }
      if (profile) {
        void logUserActivity(uid, profile.displayName, 'logout', 'Cierre de sesión voluntario', false);
      }
      if (profile?.activeDeviceId === myDeviceId) {
        try {
          await releaseActiveDevice(uid);
        } catch {
          // continue signing out cleanly
        }
      }
    }
    await signOut(auth);
    showToast('Sesión cerrada.');
  };

  const trackActivity = useCallback(
    (action: ActivityAction, detail: string, suspicious = false) => {
      if (!uid || !profile || isAdmin) return;
      if (action === 'open_section') {
        const now = Date.now();
        if (
          lastLoggedSectionRef.current.sec === detail &&
          now - lastLoggedSectionRef.current.at < 30_000
        ) {
          return;
        }
        lastLoggedSectionRef.current = { sec: detail, at: now };
      }
      void logUserActivity(uid, profile.displayName, action, detail, suspicious);
    },
    [uid, profile, isAdmin]
  );

  const handleEnterFromSplash = (sec: SectionId, focusCompra = false) => {
    setShowSplash(false);
    setSection(sec);
    trackActivity('open_section', `Sección: ${sec}`);
    if (focusCompra) {
      setFocusCompraTrigger((n) => n + 1);
    }
  };

  const handleOpenNotfall = () => {
    trackActivity('notfall_opened', 'Abrió ventana NOTFALL');
    setNotfallEmailTo(sosEmails.join(', '));
    setNotfallPhonesDraft(sosTelefonos.join(', '));
    setNotfallSubject('Aviso desde Cuidapp — NOTFALL');
    setNotfallBody(sosMensaje || '');
    setNotfallSentPhones({});
    setNotfallCoords(null);
    setNotfallOpen(true);

    if (navigator.geolocation) {
      setNotfallGpsStatus('Obteniendo ubicación GPS de alta precisión...');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy || 0);
          setNotfallCoords({ lat, lng, accuracy });
          setNotfallGpsStatus(`GPS de alta precisión listo (±${accuracy} m).`);
        },
        () => {
          setNotfallGpsStatus('No se pudo obtener el GPS automático. Puedes reintentar o enviar el mensaje.');
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    } else {
      setNotfallGpsStatus('Tu dispositivo no admite ubicación GPS.');
    }
  };

  const handleAppendGps = () => {
    if (!navigator.geolocation) {
      setNotfallGpsStatus('Tu dispositivo no admite ubicación GPS.');
      return;
    }
    setNotfallGpsStatus('Actualizando ubicación GPS de alta precisión...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy || 0);
        setNotfallCoords({ lat, lng, accuracy });
        setNotfallGpsStatus(`GPS actualizado (±${accuracy} m).`);
      },
      () => {
        setNotfallGpsStatus('No se pudo obtener el GPS. Revisa los permisos.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleOrvenMessage = async (text: string, signal?: AbortSignal): Promise<string> => {
    if (!uid || !profile) return '';
    if (!canUseOrvenIA) {
      trackActivity('orven_blocked', `Intento usar IA bloqueada: ${text.slice(0, 60)}`, true);
      throw new Error(aiAccessInfo.reason || 'Orven IA requiere suscripción activa.');
    }
    // Detect rapid Orven IA spamming (>= 8 queries in 60s)
    const nowMs = Date.now();
    orvenRecentTsRef.current = [...orvenRecentTsRef.current.filter((t) => nowMs - t < 60_000), nowMs];
    const isSpam = orvenRecentTsRef.current.length >= 8;
    trackActivity(
      'orven_query',
      isSpam ? `Uso muy rápido (${orvenRecentTsRef.current.length}/min): ${text.slice(0, 80)}` : text.slice(0, 120),
      isSpam
    );
    if (effectiveOffline) {
      const localSnap = loadOfflineSnapshot(uid);
      const localRes = runLocalOrvenEngine(text, localSnap);
      const userMsg: ChatMessage = {
        id: `off_u_${Date.now()}`,
        ownerId: uid,
        role: 'user',
        text,
        createdAt: null,
      };
      const doneNote =
        localRes.actions.length > 0
          ? `\n\n✓ Guardado sin internet (${localRes.actions.length} acción) — se subirá al reconectar`
          : '';
      const aiMsg: ChatMessage = {
        id: `off_a_${Date.now() + 1}`,
        ownerId: uid,
        role: 'ai',
        text: `${localRes.reply}${doneNote}`,
        createdAt: null,
      };
      for (const act of localRes.actions) {
        const nextQ = enqueueOfflineAction(uid, act);
        setPendingSyncCount(nextQ.length);
      }
      setOfflineChat((prev) => [...prev.slice(-20), userMsg, aiMsg]);
      return localRes.reply;
    }

    // Save user message in parallel so it doesn't delay the chat call
    void addChatMessage(uid, 'user', text).catch((e) => console.warn('Chat save error:', e));

    const gastado = compras.reduce((a, c) => a + Number(c.total || 0), 0);
    const gastosGenTotal = gastosGenerales.reduce((a, g) => a + Number(g.total || 0), 0);
    const pres = Number(profile.presupuesto || 0);
    const faltantes = listaTienda.filter((i) => !i.tengo).map((i) => i.nombre);
    const carritoResumen = carrito.map((i) => `${i.producto} (${fmtMoney(i.total, profile.moneda)})`);
    const catalogo = productos
      .slice(0, 12)
      .map((p) => `${p.nombre}: ${fmtMoney(p.precio, profile.moneda)}/${p.unidad}`);

    const context = [
      `Moneda: ${profile.moneda} | Presupuesto: ${fmtMoney(pres, profile.moneda)} | Gastado: ${fmtMoney(gastado, profile.moneda)} | Disponible: ${fmtMoney(pres - gastado, profile.moneda)}`,
      `Gastos generales: ${fmtMoney(gastosGenTotal, profile.moneda)} | Deuda: ${fmtMoney(profile.deuda || 0, profile.moneda)}`,
      `Carrito (${carrito.length}): ${carritoResumen.join(', ') || 'vacío'}`,
      `Lista faltantes: ${faltantes.join(', ') || 'ninguno'}`,
      `Catálogo: ${catalogo.join(' | ') || 'vacío'}`,
    ].join('\n');

    const history = chat.slice(-4).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 350),
    }));

    const timeoutCtrl = new AbortController();
    const timer = setTimeout(() => timeoutCtrl.abort(), 18000);
    const onExternalAbort = () => timeoutCtrl.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        return '';
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let res: Response;
    try {
      res = await fetch('/api/orven/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text.slice(0, 1500),
          context,
          history,
          training: trainingPrompt,
          model: orvenModel,
        }),
        signal: timeoutCtrl.signal,
      });
    } catch {
      if (signal?.aborted) return '';
      // Seamless automatic offline fallback on network drop or slow connection!
      const localSnap = loadOfflineSnapshot(uid);
      const localRes = runLocalOrvenEngine(text, localSnap);
      for (const act of localRes.actions) {
        const nextQ = enqueueOfflineAction(uid, act);
        setPendingSyncCount(nextQ.length);
      }
      const note =
        localRes.actions.length > 0
          ? `\n\n✓ Guardado localmente (${localRes.actions.length} acción) — se sincronizará al volver la red`
          : '';
      const aiMsg: ChatMessage = {
        id: `off_f_${Date.now()}`,
        ownerId: uid,
        role: 'ai',
        text: `${localRes.reply}${note}`,
        createdAt: null,
      };
      setOfflineChat((prev) => [...prev.slice(-20), aiMsg]);
      return localRes.reply;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }

    const data = (await res.json().catch(() => ({}))) as {
      reply?: string;
      actions?: OrvenAction[];
      error?: string;
    };
    if (!res.ok || !data.reply) {
      throw new Error(data.error || 'No se pudo obtener respuesta de March-0.01.');
    }
    if (signal?.aborted) return '';

    const doneLabels: string[] = [];
    const failedLabels: string[] = [];
    const actions = Array.isArray(data.actions) ? data.actions : [];
    const fh = ahora();

    const findCatalogMatch = (rawName: string) => {
      const low = rawName.trim().toLowerCase();
      if (!low) return undefined;
      return (
        productos.find((p) => p.nombre.toLowerCase() === low) ||
        productos.find(
          (p) => p.nombre.toLowerCase().includes(low) || low.includes(p.nombre.toLowerCase())
        )
      );
    };

    const resolvePriceAndTotal = (
      qty: number,
      rawPrice: number,
      rawTotal: number,
      catalogPrice = 0
    ): { unitPrice: number; total: number } => {
      if (rawTotal > 0 && rawPrice > 0) {
        // Prefer rawTotal when both are given to avoid multiplying an already-total value by qty
        const expectedFromUnit = Number((qty * rawPrice).toFixed(2));
        if (Math.abs(expectedFromUnit - rawTotal) <= 0.05) {
          return { unitPrice: Number(rawPrice.toFixed(2)), total: Number(rawTotal.toFixed(2)) };
        }
        if (qty > 1 && Math.abs(rawPrice - rawTotal) <= 0.05) {
          // Model copied total into both fields
          return {
            unitPrice: Number((rawTotal / qty).toFixed(2)),
            total: Number(rawTotal.toFixed(2)),
          };
        }
        return {
          unitPrice: Number((rawTotal / qty).toFixed(2)),
          total: Number(rawTotal.toFixed(2)),
        };
      }
      if (rawTotal > 0) {
        return {
          unitPrice: Number((rawTotal / qty).toFixed(2)),
          total: Number(rawTotal.toFixed(2)),
        };
      }
      if (rawPrice > 0) {
        return {
          unitPrice: Number(rawPrice.toFixed(2)),
          total: Number((qty * rawPrice).toFixed(2)),
        };
      }
      if (catalogPrice > 0) {
        return {
          unitPrice: Number(catalogPrice.toFixed(2)),
          total: Number((qty * catalogPrice).toFixed(2)),
        };
      }
      return { unitPrice: 0, total: 0 };
    };

    const normalizeUnidad = (raw: unknown, fallback: Unidad = 'und'): Unidad => {
      const s = String(raw || '').trim().toLowerCase();
      if (!s) return fallback;
      if (/^(kg|kilo|kilos|kilogramo|kilogramos)$/.test(s)) return 'kg';
      if (/^(lb|lbs|libra|libras)$/.test(s)) return 'lb';
      if (/^(g|gr|grs|gramo|gramos)$/.test(s)) return 'g';
      if (/^(lt|lts|l|litro|litros)$/.test(s)) return 'lt';
      if (/^(ml|mililitro|mililitros)$/.test(s)) return 'ml';
      if (/^(und|unid|unidad|unidades|pieza|piezas|paquete|paquetes|funda|fundas|cubeta|cubetas)$/.test(s)) {
        return 'und';
      }
      return fallback;
    };

    const checkoutActions = actions.filter((a) => a.type === 'finalizar_carrito');
    const parallelActions = actions.filter((a) => a.type !== 'finalizar_carrito');

    const runAction = async (act: OrvenAction): Promise<void> => {
      const rawNombre = String(act.nombre || '').trim();
      const nombre = rawNombre
        ? rawNombre.charAt(0).toUpperCase() + rawNombre.slice(1)
        : '';
      try {
        const match = findCatalogMatch(nombre);
        const cat: Categoria =
          act.categoria === 'hogar' || act.categoria === 'hormiga'
            ? act.categoria
            : act.categoria === 'comida'
              ? 'comida'
              : match?.categoria || 'comida';
        const und: Unidad = normalizeUnidad(act.unidad, match?.unidad || 'und');
        const qty = Math.max(0.001, Number(act.cantidad) || 1);
        const rawPrice = Math.max(0, Number(act.precio) || 0);
        const rawTotal = Math.max(0, Number(act.total) || 0);

        if (act.type === 'add_producto' && nombre) {
          const { unitPrice } = resolvePriceAndTotal(qty, rawPrice, rawTotal, match?.precio || 0);
          const codeBase =
            nombre
              .replace(/[^a-zA-Z0-9]/g, '')
              .toUpperCase()
              .slice(0, 3) || 'PRD';
          const codigo = (
            act.codigo || `${codeBase}-${Math.floor(10 + Math.random() * 89)}`
          ).toUpperCase();
          await addProducto(uid, {
            codigo,
            nombre,
            categoria: cat,
            unidad: und,
            precio: unitPrice,
          });
          doneLabels.push(`Catálogo: ${nombre} (${fmtMoney(unitPrice, profile.moneda)}/${und})`);
        } else if (act.type === 'add_carrito' && nombre) {
          const { unitPrice, total } = resolvePriceAndTotal(
            qty,
            rawPrice,
            rawTotal,
            match?.precio || 0
          );
          await addCarritoItem(uid, {
            producto: nombre,
            categoria: cat,
            cantidad: qty,
            unidad: und,
            precioUnitario: unitPrice,
            total,
            tiendaNombre: '',
            tiendaTel: '',
          });
          doneLabels.push(
            `Carrito: ${qty} ${und} ${nombre} (${fmtMoney(total, profile.moneda)})`
          );
        } else if (act.type === 'add_compra' && nombre) {
          const { unitPrice, total } = resolvePriceAndTotal(
            qty,
            rawPrice,
            rawTotal,
            match?.precio || 0
          );
          await addCompra(uid, {
            fecha: fh.fecha,
            hora: fh.hora,
            producto: nombre,
            categoria: cat,
            cantidad: qty,
            unidad: und,
            precioUnitario: unitPrice,
            total,
          });
          doneLabels.push(
            `Compra: ${qty} ${und} ${nombre} (${fmtMoney(total, profile.moneda)})`
          );
        } else if (act.type === 'add_lista' && nombre) {
          await addListaItem(uid, nombre, false);
          doneLabels.push(`Lista: ${nombre}`);
        } else if (act.type === 'add_gasto_general' && nombre) {
          const amount = rawTotal > 0 ? rawTotal : rawPrice;
          if (amount > 0) {
            const urg: Urgencia =
              act.urgencia === 'muy_alta' ||
              act.urgencia === 'alta' ||
              act.urgencia === 'muy_baja'
                ? act.urgencia
                : 'baja';
            await addGastoGeneral(uid, {
              detalle: nombre,
              urgencia: urg,
              total: Number(amount.toFixed(2)),
            });
            doneLabels.push(`Gasto general: ${nombre} (${fmtMoney(amount, profile.moneda)})`);
          } else {
            failedLabels.push(`Faltó el monto para: ${nombre}`);
          }
        } else if (act.type === 'finalizar_carrito') {
          if (carrito.length > 0) {
            await finalizarCarritoDb(uid, carrito, fh.fecha, fh.hora);
            doneLabels.push(`Carrito cobrado (${carrito.length})`);
          } else {
            failedLabels.push('El carrito está vacío');
          }
        }
      } catch (actErr) {
        console.warn('Orven action error:', actErr);
        failedLabels.push(`No se pudo guardar: ${nombre || act.type}`);
      }
    };

    if (parallelActions.length > 0) {
      await Promise.all(parallelActions.map((act) => runAction(act)));
    }
    for (const act of checkoutActions) {
      await runAction(act);
    }

    if (doneLabels.length > 0) {
      showToast(`Listo: ${doneLabels.join(' · ')}`);
    } else if (failedLabels.length > 0) {
      showToast(failedLabels.join(' · '));
    }

    const spokenReply =
      failedLabels.length > 0 && doneLabels.length === 0
        ? failedLabels.join('. ')
        : data.reply;
    const summaryLines = [
      ...doneLabels.map((l) => `✓ ${l}`),
      ...failedLabels.map((l) => `⚠ ${l}`),
    ];
    const savedReply =
      summaryLines.length > 0 ? `${data.reply}\n\n${summaryLines.join('\n')}` : data.reply;

    // Save AI message in background so voice starts immediately
    void addChatMessage(uid, 'ai', savedReply).catch((e) => console.warn('Chat save error:', e));
    return spokenReply;
  };

  // Auto-sync queued offline actions when back online
  useEffect(() => {
    if (!canAccessApp || !uid || effectiveOffline || syncingOfflineRef.current) return;
    const queue = getOfflineQueue(uid);
    if (!queue.length) {
      setPendingSyncCount(0);
      return;
    }

    let cancelled = false;
    syncingOfflineRef.current = true;
    setSyncingOffline(true);

    const runSync = async () => {
      const fh = ahora();
      let synced = 0;
      for (const item of queue) {
        if (cancelled) break;
        const act = item.action;
        const nombre = String(act.nombre || '').trim();
        const cat: Categoria =
          act.categoria === 'hogar' || act.categoria === 'hormiga' ? act.categoria : 'comida';
        const und: Unidad =
          act.unidad === 'kg' ||
          act.unidad === 'lb' ||
          act.unidad === 'g' ||
          act.unidad === 'lt' ||
          act.unidad === 'ml'
            ? act.unidad
            : 'und';
        const qty = Math.max(0.001, Number(act.cantidad) || 1);
        const unitP = Math.max(0, Number(act.precio) || 0);
        const tot = Math.max(0, Number(act.total) || Number((qty * unitP).toFixed(2)));
        try {
          if (act.type === 'add_compra' && nombre) {
            await addCompra(uid, {
              fecha: fh.fecha,
              hora: fh.hora,
              producto: nombre,
              categoria: cat,
              cantidad: qty,
              unidad: und,
              precioUnitario: unitP || (qty > 0 ? Number((tot / qty).toFixed(2)) : 0),
              total: tot,
            });
            synced++;
          } else if (act.type === 'add_carrito' && nombre) {
            await addCarritoItem(uid, {
              producto: nombre,
              categoria: cat,
              cantidad: qty,
              unidad: und,
              precioUnitario: unitP || (qty > 0 ? Number((tot / qty).toFixed(2)) : 0),
              total: tot,
              tiendaNombre: '',
              tiendaTel: '',
            });
            synced++;
          } else if (act.type === 'add_lista' && nombre) {
            await addListaItem(uid, nombre, false);
            synced++;
          } else if (act.type === 'add_gasto_general' && nombre && tot > 0) {
            const urg: Urgencia =
              act.urgencia === 'muy_alta' || act.urgencia === 'alta' || act.urgencia === 'muy_baja'
                ? act.urgencia
                : 'baja';
            await addGastoGeneral(uid, { detalle: nombre, urgencia: urg, total: tot });
            synced++;
          } else if (act.type === 'finalizar_carrito' && carrito.length > 0) {
            await finalizarCarritoDb(uid, carrito, fh.fecha, fh.hora);
            synced++;
          }
        } catch (err) {
          console.warn('Offline sync item skipped:', err);
        }
      }
      clearOfflineQueue(uid);
      setPendingSyncCount(0);
      setOfflineChat([]);
      setSyncingOffline(false);
      syncingOfflineRef.current = false;
      if (synced > 0 && !cancelled) {
        showToast(`Sincronizados ${synced} registro(s) guardados sin internet.`);
      }
    };

    void runSync();
    return () => {
      cancelled = true;
    };
  }, [canAccessApp, uid, effectiveOffline, carrito, showToast]);

  const handleExportBackup = () => {
    if (!profile) return;
    const payload: BackupPayload = {
      config: {
        moneda: profile.moneda,
        presupuesto: profile.presupuesto,
        semanas: profile.semanas,
        semanaActiva: profile.semanaActiva,
        deuda: profile.deuda,
        alertaPct: profile.alertaPct,
        sosTelefonos,
      },
      productos: productos.map((p) => ({
        codigo: p.codigo,
        nombre: p.nombre,
        categoria: p.categoria,
        unidad: p.unidad,
        precio: p.precio,
      })),
      compras: compras.map((c) => ({
        fecha: c.fecha,
        hora: c.hora,
        producto: c.producto,
        categoria: c.categoria,
        cantidad: c.cantidad,
        unidad: c.unidad,
        precioUnitario: c.precioUnitario,
        total: c.total,
        tiendaNombre: c.tiendaNombre,
        tiendaTel: c.tiendaTel,
      })),
      gastosGenerales: gastosGenerales.map((g) => ({
        fecha: g.fecha,
        hora: g.hora,
        detalle: g.detalle,
        urgencia: g.urgencia,
        total: g.total,
      })),
      listaTienda: listaTienda.map((i) => ({
        nombre: i.nombre,
        tengo: i.tengo,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cuidapp_Respaldo_${ahora().fecha}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo descargado.');
  };

  if (!authReady || loadingProfile) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="text-center">
          <div className="cuidapp-logo-gradient text-4xl font-black mb-2">Cuidapp</div>
          <p className="text-sm text-[#9eb0a6]">Cargando tu cuenta en Firebase...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <AuthScreen
        loading={authLoading || loadingProfile}
        expiredMessage={null}
        authError={authError}
        signedInEmail={user?.email || null}
        onGoogleSignIn={() => void handleGoogleSignIn()}
        onRetry={user ? () => void loadUserProfile(user) : undefined}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (!isAdmin && (accessStatus !== 'approved' || isPlanExpired)) {
    const expiredReason =
      profile.planType === 'paid_month'
        ? 'Tu mes pagado ha vencido. Adjunta el comprobante de tu nuevo pago para reactivar tu cuenta.'
        : 'Tu período de prueba ha terminado. Adjunta tu comprobante de pago mensual para continuar usando Cuidapp.';
    return (
      <AccessRequestScreen
        displayName={profile.displayName}
        email={user.email || ''}
        accessStatus={accessStatus}
        hasReceipt={Boolean(profile.hasReceipt)}
        isExpired={isPlanExpired}
        expiredReason={isPlanExpired ? expiredReason : null}
        pricing={pricing}
        onSubmitReceipt={async (input) => {
          await submitPaymentReceipt(user.uid, input);
          trackActivity('receipt_submitted', `Comprobante App: ${input.fileName}`);
          showToast('Comprobante enviado al administrador.');
        }}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const parsedNotfallEmails = notfallEmailTo
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  const parsedNotfallPhones = notfallPhonesDraft
    .split(/[,;\s]+/)
    .map((p) => p.replace(/\D+/g, ''))
    .filter(Boolean);
  const notfallMapUrl = notfallCoords
    ? `https://www.google.com/maps?q=${notfallCoords.lat},${notfallCoords.lng}`
    : '';
  const notfallMapEmbedUrl = notfallCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${notfallCoords.lng - 0.0035}%2C${notfallCoords.lat - 0.0025}%2C${notfallCoords.lng + 0.0035}%2C${notfallCoords.lat + 0.0025}&layer=mapnik&marker=${notfallCoords.lat}%2C${notfallCoords.lng}`
    : '';
  const notfallTimeStamp = `${ahora().fecha} ${ahora().hora}`;
  const notfallFinalMessage = [
    notfallBody.trim() || 'Aviso desde Cuidapp — NOTFALL',
    notfallCoords
      ? `Ubicación exacta (Google Maps): ${notfallMapUrl}\nCoordenadas: ${notfallCoords.lat.toFixed(6)}, ${notfallCoords.lng.toFixed(6)} (±${notfallCoords.accuracy} m)\nFecha/Hora: ${notfallTimeStamp}`
      : `Fecha/Hora: ${notfallTimeStamp}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const notfallMailtoHref = buildMailtoHref(
    parsedNotfallEmails,
    notfallSubject || 'Aviso desde Cuidapp — NOTFALL',
    notfallFinalMessage
  );
  const nextPendingPhone = parsedNotfallPhones.find((p) => !notfallSentPhones[p]) || parsedNotfallPhones[0] || '';
  const notfallWaHref = buildWhatsAppHref(nextPendingPhone, notfallFinalMessage);

  return (
    <div className="min-h-dvh flex flex-col">
      <AutoUpdateBanner enabled={canReceiveUpdates} />
      <SplashMenu
        visible={showSplash}
        isAdmin={isAdmin}
        userName={profile.displayName}
        planTier={effectiveTier}
        onEnter={handleEnterFromSplash}
        onNotfall={handleOpenNotfall}
        onSignOut={() => void handleSignOut()}
      />

      <header className="sticky top-0 z-30 border-b border-[#1f3328] bg-[#070c09]/92 backdrop-blur-md safe-top no-print">
        <div className="max-w-[1020px] mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowSplash(true)}
            className="flex items-center gap-2.5 text-left cursor-pointer"
            title="Volver al menú"
          >
            <div className="w-10 h-10 rounded-[13px] bg-gradient-to-br from-[#00c853] to-emerald-600 text-white grid place-items-center font-black text-lg shrink-0">
              C
            </div>
            <div>
              <h1 className="text-base font-black text-white leading-tight">Cuidapp</h1>
              <div className="flex items-center gap-1 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-green-400 bg-green-500/15 px-1.5 py-0.5 rounded-full">
                  ● Nube
                </span>
                <span
                  className={`inline-flex items-center text-[10px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                    isAdmin
                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                      : PLAN_TIERS[effectiveTier].badgeClass
                  }`}
                >
                  {isAdmin ? 'Admin' : PLAN_TIERS[effectiveTier].name}
                </span>
              </div>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowSplash(true)}
              className="min-h-[36px] px-2.5 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Inicio</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setSection('admin')}
                className="min-h-[36px] px-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs font-bold inline-flex items-center gap-1 hover:bg-amber-500/20 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleWakeWord}
              className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                wakeWordEnabled
                  ? 'border-[#00e676] bg-[#00c853]/25 text-[#00e676]'
                  : 'border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:bg-white/10'
              }`}
              title={
                wakeWordEnabled
                  ? wakeWordActive
                    ? 'Escuchando «Orven» — pulsa para desactivar'
                    : '«Oye Orven» en pausa — pulsa para desactivar'
                  : 'Activar escucha «Oye Orven»'
              }
              aria-label="Activar Oye Orven"
            >
              <Ear className={`w-3.5 h-3.5 ${wakeWordActive ? 'animate-pulse' : ''}`} />
              <span className="hidden lg:inline">Orven</span>
            </button>
            <button
              type="button"
              onClick={handleToggleOffline}
              className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                effectiveOffline
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-[#1f3328] bg-white/5 text-[#00e676] hover:bg-white/10'
              }`}
              title={effectiveOffline ? 'Volver a en línea' : 'Activar modo sin internet'}
              aria-label="Modo sin internet"
            >
              {effectiveOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              <span className="hidden lg:inline">{effectiveOffline ? 'Offline' : 'Online'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenNotfall}
              className="min-h-[36px] px-2.5 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              NOTFALL
            </button>
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              className="min-h-[36px] px-2.5 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-white/10 cursor-pointer"
              title="PDF"
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden md:inline">PDF</span>
            </button>
            <button
              type="button"
              onClick={() => exportComprasCsv(compras)}
              className="min-h-[36px] px-2.5 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-white/10 cursor-pointer"
              title="Excel / CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[36px] px-2.5 rounded-xl border border-red-500/45 bg-red-500/15 text-red-300 text-xs font-bold inline-flex items-center gap-1 hover:bg-red-500/25 cursor-pointer"
              title="Salir"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1020px] mx-auto px-3.5 pt-3 pb-24 space-y-4 no-print">
        {!isAdmin && diasRestantes <= 5 && (
          <div className="rounded-xl border border-amber-700 bg-amber-500/15 px-3.5 py-2.5 text-sm font-bold text-amber-300">
            Aviso: tu {profile.planType === 'paid_month' ? 'mes pagado' : 'prueba gratuita'} vence en{' '}
            {diasRestantes} día(s). Contacta al administrador para renovar tu cuenta.
          </div>
        )}

        <BudgetStrip
          profile={profile}
          compras={compras}
          onSelectSemana={async (idx) => {
            await updateUserBudgetConfig(uid!, { semanaActiva: idx });
          }}
        />

        {section === 'analisis' && (
          <AnalisisSection
            profile={profile}
            productos={productos}
            compras={compras}
            gastosGenerales={gastosGenerales}
          />
        )}

        {section === 'general' && (
          <GeneralSection
            moneda={profile.moneda}
            gastosGenerales={gastosGenerales}
            listaTienda={listaTienda}
            productos={productos}
            onAddGasto={async (input) => {
              await addGastoGeneral(uid!, input);
              trackActivity('expense_added', `${input.detalle} (${fmtMoney(input.total, profile.moneda)})`);
              showToast('Gasto general guardado.');
            }}
            onDeleteGasto={async (id) => {
              await deleteGastoGeneral(uid!, id);
              showToast('Gasto eliminado.');
            }}
            onAddLista={async (nombre) => {
              await addListaItem(uid!, nombre, false);
              showToast('Artículo agregado.');
            }}
            onToggleLista={async (id, nextTengo) => {
              await toggleListaItem(uid!, id, nextTengo);
            }}
            onDeleteLista={async (id) => {
              await deleteListaItem(uid!, id);
            }}
            onCargarCatalogo={async () => {
              const existing = new Set(listaTienda.map((i) => i.nombre.toLowerCase()));
              const missing = productos
                .filter((p) => !existing.has(p.nombre.toLowerCase()))
                .map((p) => p.nombre);
              if (!missing.length) {
                showToast('Todo el catálogo ya está en la lista.');
                return;
              }
              await addMultipleListaItems(uid!, missing);
              showToast('Catálogo cargado a la lista.');
            }}
          />
        )}

        {section === 'compras' && (
          <ComprasSection
            moneda={profile.moneda}
            productos={productos}
            compras={compras}
            carrito={carrito}
            focusTrigger={focusCompraTrigger}
            onAddCarrito={async (input) => {
              await addCarritoItem(uid!, input);
              showToast('Agregado al carrito.');
            }}
            onDeleteCarrito={async (id) => {
              await deleteCarritoItem(uid!, id);
            }}
            onVaciarCarrito={async () => {
              await vaciarCarritoDb(uid!, carrito);
              showToast('Carrito vaciado.');
            }}
            onFinalizarCarrito={async (fecha, hora) => {
              await finalizarCarritoDb(uid!, carrito, fecha, hora);
              trackActivity('cart_checkout', `Cobró ${carrito.length} artículo(s) del carrito`);
              showToast('Carrito cobrado y registrado.');
            }}
            onAddCompra={async (input) => {
              await addCompra(uid!, input);
              trackActivity('purchase_added', `${input.producto} (${fmtMoney(input.total, profile.moneda)})`);
              showToast('Compra anotada.');
            }}
            onDeleteCompra={async (id) => {
              await deleteCompra(uid!, id);
              showToast('Compra eliminada.');
            }}
            onOpenPdf={() => setPdfOpen(true)}
          />
        )}

        {section === 'comparar' && (
          <CompararSection
            moneda={profile.moneda}
            productos={productos}
            onOpenNewProducto={() => setProductoModalOpen(true)}
            onDeleteProducto={async (id) => {
              await deleteProducto(uid!, id);
              showToast('Producto eliminado.');
            }}
          />
        )}

        {section === 'comidas' && (
          <OrvenIASection
            messages={allChatMessages}
            onSendMessage={handleOrvenMessage}
            onToast={showToast}
            wakeWordEnabled={wakeWordEnabled}
            wakeWordActive={wakeWordActive}
            wakeLockActive={wakeLockActive}
            onToggleWakeWord={handleToggleWakeWord}
            wakeTrigger={wakeTrigger}
            onWakeTriggerHandled={handleWakeTriggerHandled}
            onVoiceBusyChange={setOrvenVoiceBusy}
            aiLocked={!canUseOrvenIA}
            aiLockReason={aiAccessInfo.reason}
            aiUpgradeNeeded={aiAccessInfo.isUpgradeNeeded}
            aiPendingReview={profile.aiAccessStatus === 'pending'}
            aiPriceLabel={
              pricing
                ? aiAccessInfo.isUpgradeNeeded
                  ? [
                      getTierPrice(pricing, 'plus') > 0
                        ? `Plus ${fmtMoney(getTierPrice(pricing, 'plus'), pricing.monedaPrecio)}`
                        : '',
                      getTierPrice(pricing, 'ultra') > 0
                        ? `Ultra ${fmtMoney(getTierPrice(pricing, 'ultra'), pricing.monedaPrecio)}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  : pricing.precioIaMensual > 0
                    ? `${fmtMoney(pricing.precioIaMensual, pricing.monedaPrecio)} / mes`
                    : undefined
                : undefined
            }
            paymentNote={pricing?.notaPago || undefined}
            customWelcome={aiTraining?.enabled ? aiTraining.welcomeMessage : ''}
            offlineMode={effectiveOffline}
            onToggleOffline={handleToggleOffline}
            pendingSyncCount={pendingSyncCount}
            aiModel={orvenModel}
            onChangeAiModel={handleChangeOrvenModel}
            onSubmitAiReceipt={async (input) => {
              await submitAiPaymentReceipt(uid!, input);
              trackActivity('ai_receipt_submitted', `Comprobante IA: ${input.fileName}`);
              showToast('Comprobante de Orven IA enviado al administrador.');
            }}
          />
        )}

        {section === 'presupuesto' && (
          <PresupuestoSection
            profile={profile}
            onSaveConfig={async (patch: {
              moneda: Moneda;
              presupuesto: number;
              deuda: number;
              semanas: [number, number, number, number];
            }) => {
              await updateUserBudgetConfig(uid!, patch);
              showToast('Presupuesto guardado en la nube.');
            }}
            onExportBackup={handleExportBackup}
            onImportBackup={async (data) => {
              await importBackupToFirestore(uid!, user.email || '', data);
              showToast('Respaldo importado a la nube.');
            }}
            onOpenReset={() => setResetOpen(true)}
          />
        )}

        {section === 'servicios' && (
          <ServiciosSection
            sosTelefonos={sosTelefonos}
            sosEmails={sosEmails}
            sosMensaje={sosMensaje}
            planTier={effectiveTier}
            soporteWhatsApp={pricing?.soporteWhatsApp || ''}
            soporteEmail={pricing?.soporteEmail || ''}
            onSaveSos={async (phones, emails, mensaje) => {
              await saveSosSettings(uid!, user.email || '', phones, emails, mensaje);
              setSosTelefonos(phones.map((p) => p.replace(/\D+/g, '')).filter(Boolean).slice(0, 3));
              setSosEmails(emails.map((e) => e.trim().toLowerCase()).filter(Boolean).slice(0, 3));
              setSosMensaje(mensaje.trim().slice(0, 400));
              showToast('Contactos y correos NOTFALL guardados.');
            }}
            onTriggerNotfall={handleOpenNotfall}
          />
        )}

        {section === 'admin' && isAdmin && (
          <AdminSection currentAdminUid={uid!} onToast={showToast} />
        )}
      </main>

      <nav className="fixed left-0 right-0 bottom-0 z-30 border-t border-[#00c853]/20 bg-[#070c09]/95 backdrop-blur-md px-2 pt-1.5 pb-1.5 safe-bottom no-print">
        <div className="max-w-[1020px] mx-auto grid grid-cols-4 gap-1">
          {[
            { id: 'analisis' as SectionId, label: 'Inicio', Icon: TrendingDown },
            { id: 'compras' as SectionId, label: 'Compras', Icon: ShoppingCart },
            { id: 'comparar' as SectionId, label: 'Productos', Icon: Scale },
            { id: 'comidas' as SectionId, label: 'Orven IA', Icon: Bot },
          ].map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`min-h-[54px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-xs font-extrabold transition cursor-pointer ${
                  active ? 'bg-[#00c853]/15 text-[#00e676]' : 'text-[#9eb0a6] hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <PdfModal
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        compras={compras}
        listaTienda={listaTienda}
        moneda={profile.moneda}
      />

      <ProductoModal
        open={productoModalOpen}
        onClose={() => setProductoModalOpen(false)}
        onSave={async (input: {
          codigo: string;
          nombre: string;
          categoria: Categoria;
          unidad: Unidad;
          precio: number;
        }) => {
          await addProducto(uid!, input);
          trackActivity('product_added', `${input.nombre} (${fmtMoney(input.precio, profile.moneda)})`);
          showToast('Producto agregado.');
        }}
      />

      <ConfirmResetModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirmReset={async () => {
          await resetAllUserData(uid!);
          trackActivity('reset_data', 'Reinició todos los datos de la cuenta a 0', true);
          showToast('Datos reiniciados en 0.');
        }}
      />

      {/* Green NOTFALL modal with Email, GPS Map link & multi-recipient WhatsApp queue */}
      {notfallOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNotfallOpen(false);
          }}
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-[22px] border border-[#00c853]/45 bg-[#0d1410] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-[#00e676] font-black text-lg">
                <Mail className="w-5 h-5" />
                NOTFALL — Enviar aviso
              </div>
              <button
                type="button"
                onClick={() => setNotfallOpen(false)}
                className="p-1.5 rounded-lg border border-[#1f3328] text-[#9eb0a6] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 mb-4">
              {/* GPS Map location box */}
              <div className="rounded-xl border border-[#00c853]/35 bg-[#08120c] p-3 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-extrabold text-[#00e676] inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    Ubicación con Mapa
                  </span>
                  <button
                    type="button"
                    onClick={handleAppendGps}
                    className="text-[11px] font-bold text-white bg-[#00c853]/25 hover:bg-[#00c853]/40 px-2 py-0.5 rounded-md cursor-pointer"
                  >
                    Actualizar GPS
                  </button>
                </div>
                {notfallGpsStatus && (
                  <div className="text-[#9eb0a6]">{notfallGpsStatus}</div>
                )}
                {notfallCoords && (
                  <div className="mt-2 space-y-2">
                    <div className="w-full h-[150px] rounded-xl overflow-hidden border border-[#1f3328] bg-[#070c09]">
                      <iframe
                        title="Vista previa del mapa NOTFALL"
                        src={notfallMapEmbedUrl}
                        className="w-full h-full border-0"
                        loading="lazy"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-200">
                        {notfallCoords.lat.toFixed(6)}, {notfallCoords.lng.toFixed(6)} (±{notfallCoords.accuracy} m)
                      </span>
                      <a
                        href={notfallMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-extrabold text-[#00e676] underline"
                      >
                        Abrir en Google Maps
                      </a>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Números de WhatsApp (todos recibirán el mensaje con mapa)
                </label>
                <input
                  type="text"
                  value={notfallPhonesDraft}
                  onChange={(e) => setNotfallPhonesDraft(e.target.value)}
                  placeholder="593991234567, 593987654321"
                  className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Correo(s) destino (separados por coma)
                </label>
                <input
                  type="text"
                  value={notfallEmailTo}
                  onChange={(e) => setNotfallEmailTo(e.target.value)}
                  placeholder="ejemplo@correo.com"
                  className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">Asunto del email</label>
                <input
                  type="text"
                  maxLength={120}
                  value={notfallSubject}
                  onChange={(e) => setNotfallSubject(e.target.value)}
                  placeholder="Asunto"
                  className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Mensaje (se adjunta automáticamente el enlace del mapa)
                </label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={notfallBody}
                  onChange={(e) => setNotfallBody(e.target.value)}
                  placeholder="Escribe cualquier mensaje para enviar por email o WhatsApp..."
                  className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-sm text-white resize-none"
                />
              </div>

              {/* Per-recipient instant WhatsApp buttons */}
              {parsedNotfallPhones.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#9eb0a6]">
                    Envío directo a cada número ({Object.values(notfallSentPhones).filter(Boolean).length}/{parsedNotfallPhones.length})
                  </div>
                  <div className="grid gap-1.5">
                    {parsedNotfallPhones.map((phone, idx) => {
                      const sent = Boolean(notfallSentPhones[phone]);
                      return (
                        <a
                          key={phone}
                          href={buildWhatsAppHref(phone, notfallFinalMessage)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            setNotfallSentPhones((prev) => ({ ...prev, [phone]: true }))
                          }
                          className={`min-h-[38px] px-3 rounded-xl border text-xs font-extrabold flex items-center justify-between transition ${
                            sent
                              ? 'border-[#00c853] bg-[#00c853]/25 text-white'
                              : 'border-[#1f3328] bg-white/5 text-[#00e676] hover:bg-[#00c853]/15'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <MessageCircle className="w-3.5 h-3.5" />
                            Contacto #{idx + 1}: +{phone}
                          </span>
                          <span>{sent ? 'Abierto ✓' : 'Enviar →'}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={notfallWaHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (nextPendingPhone) {
                    setNotfallSentPhones((prev) => ({ ...prev, [nextPendingPhone]: true }));
                  }
                }}
                className="min-h-[44px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                {parsedNotfallPhones.length > 1
                  ? Object.values(notfallSentPhones).filter(Boolean).length < parsedNotfallPhones.length
                    ? `WhatsApp (${Object.values(notfallSentPhones).filter(Boolean).length + 1}/${parsedNotfallPhones.length})`
                    : 'Reenviar WhatsApp'
                  : 'Enviar WhatsApp'}
              </a>
              <a
                href={notfallMailtoHref}
                onClick={() => setNotfallOpen(false)}
                className="min-h-[44px] rounded-xl border border-emerald-400/50 bg-emerald-600/20 hover:bg-emerald-600/30 text-[#00e676] font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" />
                Enviar por Email
              </a>
            </div>
            {parsedNotfallPhones.length > 1 && (
              <p className="mt-2 text-[11px] text-center text-[#9eb0a6]">
                WhatsApp requiere confirmar el envío por cada contacto desde tu dispositivo. Pulsa el botón para ir uno por uno al instante con el mapa incluido.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Live Admin Warning Modal */}
      {!isAdmin &&
        Boolean(profile.adminWarningText) &&
        (profile.adminWarningAt?.toMillis?.() ?? 0) >
          (profile.adminWarningSeenAt?.toMillis?.() ?? 0) && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 no-print">
            <div
              className={`w-full max-w-sm rounded-[24px] border p-5 shadow-2xl space-y-4 ${
                profile.adminWarningSeverity === 'urgent'
                  ? 'border-red-500/70 bg-[#1a0b0b]'
                  : profile.adminWarningSeverity === 'info'
                    ? 'border-sky-500/70 bg-[#0b1318]'
                    : 'border-amber-500/70 bg-[#181308]'
              }`}
            >
              <div
                className={`flex items-center gap-2 font-black text-base ${
                  profile.adminWarningSeverity === 'urgent'
                    ? 'text-red-300'
                    : profile.adminWarningSeverity === 'info'
                      ? 'text-sky-200'
                      : 'text-amber-200'
                }`}
              >
                <AlertTriangle className="w-5 h-5 shrink-0" />
                {profile.adminWarningSeverity === 'urgent'
                  ? 'Advertencia urgente del administrador'
                  : profile.adminWarningSeverity === 'info'
                    ? 'Aviso del administrador'
                    : 'Advertencia del administrador'}
              </div>
              <p className="text-sm text-white leading-relaxed whitespace-pre-line">
                {profile.adminWarningText}
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await acknowledgeAdminWarning(uid!);
                    trackActivity('warning_seen', 'Usuario confirmó lectura de advertencia');
                  } catch {
                    showToast('No se pudo confirmar la advertencia.');
                  }
                }}
                className={`w-full min-h-[44px] rounded-xl font-extrabold text-sm cursor-pointer ${
                  profile.adminWarningSeverity === 'urgent'
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : profile.adminWarningSeverity === 'info'
                      ? 'bg-sky-500 hover:bg-sky-600 text-black'
                      : 'bg-amber-500 hover:bg-amber-600 text-black'
                }`}
              >
                Entendido
              </button>
            </div>
          </div>
        )}

      <OrvenMascot
        visible={canAccessApp && canUseOrvenIA && !showSplash}
        messages={allChatMessages}
        offlineMode={effectiveOffline}
        pendingSyncCount={pendingSyncCount}
        onToggleOffline={handleToggleOffline}
        onSendMessage={handleOrvenMessage}
        onOpenFullChat={() => setSection('comidas')}
        onToast={showToast}
        aiModel={orvenModel}
        onChangeAiModel={handleChangeOrvenModel}
      />

      <OfflineIndicator
        manualOffline={manualOffline}
        pendingCount={pendingSyncCount}
        syncing={syncingOffline}
      />

      {/* Toast */}
      <div
        className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#00c853] px-5 py-2.5 text-sm font-extrabold text-white shadow-xl transition-all duration-200 pointer-events-none no-print ${
          toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
        }`}
      >
        {toast || ''}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CuidappMain />
    </ErrorBoundary>
  );
}
