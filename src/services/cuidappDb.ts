import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  FIELD_LIMITS,
  type AccessStatus,
  type ActivityAction,
  type ActivityLog,
  type AiTrainingCategory,
  type AiTrainingConfig,
  type AiTrainingExample,
  type AiTrainingVoiceStyle,
  type AppPricingSettings,
  type BackupPayload,
  type CarritoItem,
  type Categoria,
  type Moneda,
  type PlanTier,
  type PlanType,
  type Unidad,
  type Urgencia,
  type UserPrivateInfo,
  type UserProfile,
  type UserReceipt,
  type UserRole,
  type WarningSeverity,
} from '../types';
import {
  ahora,
  clampNum,
  clampStr,
  getDeviceLabel,
  safeFecha,
  safeHora,
  sanitizeEmail,
  sanitizePhone,
} from '../utils/format';

const DEFAULT_PRODUCTS: Array<{
  codigo: string;
  nombre: string;
  categoria: Categoria;
  unidad: Unidad;
  precio: number;
}> = [
  { codigo: 'ARR-01', nombre: 'Arroz blanco', categoria: 'comida', unidad: 'kg', precio: 0.6 },
  { codigo: 'POL-01', nombre: 'Pollo entero', categoria: 'comida', unidad: 'kg', precio: 2.5 },
  { codigo: 'HUE-01', nombre: 'Huevos cubeta', categoria: 'comida', unidad: 'und', precio: 3.8 },
  { codigo: 'ACE-01', nombre: 'Aceite vegetal 1L', categoria: 'comida', unidad: 'lt', precio: 2.2 },
  { codigo: 'PAP-02', nombre: 'Papel higiénico', categoria: 'hogar', unidad: 'und', precio: 1.5 },
];

const DEFAULT_LISTA: Array<{ nombre: string; tengo: boolean }> = [
  { nombre: 'Arroz blanco', tengo: false },
  { nombre: 'Aceite vegetal', tengo: false },
  { nombre: 'Huevos', tengo: true },
];

const WELCOME_MESSAGE =
  "¡Hola! Soy Orven IA. Pregúntame sobre tu presupuesto, faltantes o dicta comandos como: 'agrega arroz 1.50 al carrito' o 'cobra todo'.";

const VALID_MONEDAS: Moneda[] = ['$', 'S/', 'COP $', 'MXN $'];
const VALID_CATEGORIAS: Categoria[] = ['comida', 'hogar', 'hormiga'];
const VALID_UNIDADES: Unidad[] = ['kg', 'lb', 'g', 'lt', 'ml', 'und'];
const VALID_URGENCIAS: Urgencia[] = ['muy_alta', 'alta', 'baja', 'muy_baja'];

function safeMoneda(m: unknown): Moneda {
  return VALID_MONEDAS.includes(m as Moneda) ? (m as Moneda) : '$';
}

function safeCategoria(c: unknown): Categoria {
  return VALID_CATEGORIAS.includes(c as Categoria) ? (c as Categoria) : 'comida';
}

function safeUnidad(u: unknown): Unidad {
  return VALID_UNIDADES.includes(u as Unidad) ? (u as Unidad) : 'und';
}

function safeUrgencia(u: unknown): Urgencia {
  return VALID_URGENCIAS.includes(u as Urgencia) ? (u as Urgencia) : 'baja';
}

export async function ensureUserProfileAndSeed(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let profile: UserProfile | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      profile = snap.data() as UserProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!profile) {
    const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'Usuario', FIELD_LIMITS.displayNameMax) || 'Usuario';
    const newProfilePayload = {
      uid: user.uid,
      displayName,
      role: 'client' as UserRole,
      accessStatus: 'pending' as AccessStatus,
      planType: 'none' as PlanType,
      planTier: 'pro' as PlanTier,
      paid: false,
      paidUntil: null,
      trialDays: 30,
      trialExpiresAt: null,
      hasReceipt: false,
      activeDeviceId: '',
      activeDeviceLabel: '',
      activeDeviceAt: null,
      moneda: '$' as Moneda,
      presupuesto: 0,
      semanas: [0, 0, 0, 0] as [number, number, number, number],
      semanaActiva: 0,
      deuda: 0,
      alertaPct: 80,
      seeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, newProfilePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    // Create isolated PII document (non-blocking; ensurePrivateEmailSaved also retries)
    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
        uid: user.uid,
        email: clampStr(user.email || '', FIELD_LIMITS.emailMax),
        sosTelefonos: [],
        sosEmails: [],
        sosMensaje: '',
        updatedAt: serverTimestamp(),
      });
    } catch (privErr) {
      console.warn('Initial private/info create skipped:', privErr);
    }

    // Re-read created profile with server timestamps
    try {
      const freshSnap = await getDoc(userRef);
      if (freshSnap.exists()) {
        profile = freshSnap.data() as UserProfile;
      } else {
        profile = {
          ...newProfilePayload,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        } as unknown as UserProfile;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  // One-time demo seeding guarded by profile.seeded flag (non-blocking)
  if (profile && !profile.seeded) {
    try {
      await seedInitialUserData(user.uid);
      const seededSnap = await getDoc(userRef);
      if (seededSnap.exists()) {
        profile = seededSnap.data() as UserProfile;
      }
    } catch (seedErr) {
      console.warn('Initial demo seed skipped:', seedErr);
    }
  }

  return profile!;
}

async function seedInitialUserData(uid: string): Promise<void> {
  const batchPath = `users/${uid} (seed)`;
  try {
    const batch = writeBatch(db);
    const ts = serverTimestamp();

    for (const p of DEFAULT_PRODUCTS) {
      const ref = doc(collection(db, 'users', uid, 'productos'));
      batch.set(ref, {
        ownerId: uid,
        codigo: p.codigo,
        nombre: p.nombre,
        categoria: p.categoria,
        unidad: p.unidad,
        precio: p.precio,
        createdAt: ts,
        updatedAt: ts,
      });
    }

    for (const item of DEFAULT_LISTA) {
      const ref = doc(collection(db, 'users', uid, 'listaTienda'));
      batch.set(ref, {
        ownerId: uid,
        nombre: item.nombre,
        tengo: item.tengo,
        createdAt: ts,
        updatedAt: ts,
      });
    }

    const chatRef = doc(collection(db, 'users', uid, 'chat'));
    batch.set(chatRef, {
      ownerId: uid,
      role: 'ai',
      text: WELCOME_MESSAGE,
      createdAt: ts,
    });

    batch.update(doc(db, 'users', uid), {
      seeded: true,
      updatedAt: ts,
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, batchPath);
  }
}

export async function getUserPrivateInfo(uid: string): Promise<UserPrivateInfo | null> {
  const path = `users/${uid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    return snap.exists() ? (snap.data() as UserPrivateInfo) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensurePrivateEmailSaved(uid: string, email: string): Promise<void> {
  if (!email) return;
  const path = `users/${uid}/private/info`;
  try {
    const ref = doc(db, 'users', uid, 'private', 'info');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email: clampStr(email, FIELD_LIMITS.emailMax),
        sosTelefonos: [],
        sosEmails: [],
        sosMensaje: '',
        updatedAt: serverTimestamp(),
      });
    } else if (!(snap.data() as UserPrivateInfo).email) {
      await updateDoc(ref, {
        email: clampStr(email, FIELD_LIMITS.emailMax),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveSosSettings(
  uid: string,
  email: string,
  rawPhones: string[],
  rawEmails: string[],
  rawMensaje: string
): Promise<void> {
  const path = `users/${uid}/private/info`;
  const cleanPhones = rawPhones
    .map((p) => sanitizePhone(p, FIELD_LIMITS.sosTelMax))
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.sosMaxItems);
  const cleanEmails = rawEmails
    .map(sanitizeEmail)
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.sosMaxItems);
  const cleanMensaje = clampStr(rawMensaje, FIELD_LIMITS.sosMensajeMax);

  try {
    const ref = doc(db, 'users', uid, 'private', 'info');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        email: clampStr(email, FIELD_LIMITS.emailMax),
        sosTelefonos: cleanPhones,
        sosEmails: cleanEmails,
        sosMensaje: cleanMensaje,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        email: clampStr(email, FIELD_LIMITS.emailMax),
        sosTelefonos: cleanPhones,
        sosEmails: cleanEmails,
        sosMensaje: cleanMensaje,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveSosTelefonos(uid: string, email: string, rawPhones: string[]): Promise<void> {
  const existing = await getUserPrivateInfo(uid);
  await saveSosSettings(uid, email, rawPhones, existing?.sosEmails || [], existing?.sosMensaje || '');
}

export async function claimActiveDevice(uid: string, deviceId: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeDeviceId: clampStr(deviceId, FIELD_LIMITS.deviceIdMax),
      activeDeviceLabel: getDeviceLabel(),
      activeDeviceAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function releaseActiveDevice(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeDeviceId: '',
      activeDeviceLabel: '',
      activeDeviceAt: null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitPaymentReceipt(
  uid: string,
  input: { fileName: string; mimeType: string; receiptData: string; note: string }
): Promise<void> {
  const receiptPath = `users/${uid}/private/receipt`;
  const userPath = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid, 'private', 'receipt');
    await setDoc(ref, {
      uid,
      fileName: clampStr(input.fileName, FIELD_LIMITS.receiptFileNameMax),
      mimeType: clampStr(input.mimeType, FIELD_LIMITS.receiptMimeMax),
      receiptData: String(input.receiptData || '').slice(0, FIELD_LIMITS.receiptDataMax),
      note: clampStr(input.note, FIELD_LIMITS.receiptNoteMax),
      submittedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, receiptPath);
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      accessStatus: 'pending',
      hasReceipt: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function getUserReceipt(uid: string): Promise<UserReceipt | null> {
  const path = `users/${uid}/private/receipt`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'receipt'));
    return snap.exists() ? (snap.data() as UserReceipt) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function submitAiPaymentReceipt(
  uid: string,
  input: { fileName: string; mimeType: string; receiptData: string; note: string }
): Promise<void> {
  const receiptPath = `users/${uid}/private/ai_receipt`;
  const userPath = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid, 'private', 'ai_receipt');
    await setDoc(ref, {
      uid,
      fileName: clampStr(input.fileName, FIELD_LIMITS.receiptFileNameMax),
      mimeType: clampStr(input.mimeType, FIELD_LIMITS.receiptMimeMax),
      receiptData: String(input.receiptData || '').slice(0, FIELD_LIMITS.receiptDataMax),
      note: clampStr(input.note, FIELD_LIMITS.receiptNoteMax),
      submittedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, receiptPath);
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      aiAccessStatus: 'pending',
      aiHasReceipt: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function getUserAiReceipt(uid: string): Promise<UserReceipt | null> {
  const path = `users/${uid}/private/ai_receipt`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'ai_receipt'));
    return snap.exists() ? (snap.data() as UserReceipt) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

// === GLOBAL PRICING, TIERS, SUPPORT & AI BILLING SETTINGS ===
export const DEFAULT_APP_PRICING: Omit<AppPricingSettings, 'updatedAt'> = {
  monedaPrecio: '$',
  precioPlanMensual: 0,
  precioProMensual: 0,
  precioPlusMensual: 0,
  precioUltraMensual: 0,
  precioIaMensual: 0,
  cobroIaGlobal: false,
  soporteWhatsApp: '',
  soporteEmail: '',
  notaPago: '',
};

export async function getAppPricingSettings(): Promise<AppPricingSettings | null> {
  const path = 'settings/app';
  try {
    const snap = await getDoc(doc(db, 'settings', 'app'));
    return snap.exists() ? (snap.data() as AppPricingSettings) : null;
  } catch (err) {
    console.warn('getAppPricingSettings warning:', err);
    return null;
  }
}

export async function saveAppPricingSettings(input: {
  monedaPrecio: Moneda;
  precioPlanMensual: number;
  precioProMensual?: number;
  precioPlusMensual?: number;
  precioUltraMensual?: number;
  precioIaMensual: number;
  cobroIaGlobal: boolean;
  soporteWhatsApp?: string;
  soporteEmail?: string;
  notaPago: string;
}): Promise<void> {
  const path = 'settings/app';
  const proPrice = clampNum(input.precioProMensual ?? input.precioPlanMensual, 0, FIELD_LIMITS.maxPrice);
  const plusPrice = clampNum(input.precioPlusMensual ?? 0, 0, FIELD_LIMITS.maxPrice);
  const ultraPrice = clampNum(input.precioUltraMensual ?? 0, 0, FIELD_LIMITS.maxPrice);
  const payload = {
    monedaPrecio: safeMoneda(input.monedaPrecio),
    precioPlanMensual: proPrice,
    precioProMensual: proPrice,
    precioPlusMensual: plusPrice,
    precioUltraMensual: ultraPrice,
    precioIaMensual: clampNum(input.precioIaMensual, 0, FIELD_LIMITS.maxPrice),
    cobroIaGlobal: Boolean(input.cobroIaGlobal),
    soporteWhatsApp: sanitizePhone(input.soporteWhatsApp || '', FIELD_LIMITS.sosTelMax),
    soporteEmail: sanitizeEmail(input.soporteEmail || ''),
    notaPago: clampStr(input.notaPago, FIELD_LIMITS.receiptNoteMax),
    updatedAt: serverTimestamp(),
  };
  try {
    const ref = doc(db, 'settings', 'app');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserBudgetConfig(
  uid: string,
  patch: {
    moneda?: Moneda;
    presupuesto?: number;
    semanas?: [number, number, number, number];
    semanaActiva?: number;
    deuda?: number;
    alertaPct?: number;
    displayName?: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.moneda !== undefined) updateData.moneda = safeMoneda(patch.moneda);
  if (patch.presupuesto !== undefined) updateData.presupuesto = clampNum(patch.presupuesto, 0, FIELD_LIMITS.maxMoney);
  if (patch.semanas !== undefined) {
    updateData.semanas = patch.semanas.slice(0, 4).map((v) => clampNum(v, 0, FIELD_LIMITS.maxMoney));
    while ((updateData.semanas as number[]).length < 4) (updateData.semanas as number[]).push(0);
  }
  if (patch.semanaActiva !== undefined) {
    updateData.semanaActiva = Math.min(3, Math.max(0, Math.round(Number(patch.semanaActiva) || 0)));
  }
  if (patch.deuda !== undefined) updateData.deuda = clampNum(patch.deuda, 0, FIELD_LIMITS.maxMoney);
  if (patch.alertaPct !== undefined) {
    updateData.alertaPct = Math.min(100, Math.max(1, Math.round(Number(patch.alertaPct) || 80)));
  }
  if (patch.displayName !== undefined) {
    updateData.displayName = clampStr(patch.displayName, FIELD_LIMITS.displayNameMax) || 'Usuario';
  }

  try {
    await updateDoc(doc(db, 'users', uid), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// === PRODUCTOS ===
export async function addProducto(
  uid: string,
  input: { codigo: string; nombre: string; categoria?: Categoria; unidad: Unidad; precio: number }
): Promise<void> {
  const path = `users/${uid}/productos`;
  try {
    await addDoc(collection(db, 'users', uid, 'productos'), {
      ownerId: uid,
      codigo: clampStr(input.codigo, FIELD_LIMITS.codigoMax).toUpperCase() || 'PROD',
      nombre: clampStr(input.nombre, FIELD_LIMITS.nombreMax) || 'Producto',
      categoria: safeCategoria(input.categoria),
      unidad: safeUnidad(input.unidad),
      precio: clampNum(input.precio, 0, FIELD_LIMITS.maxPrice),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteProducto(uid: string, productoId: string): Promise<void> {
  const path = `users/${uid}/productos/${productoId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'productos', productoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// === COMPRAS ===
export async function addCompra(
  uid: string,
  input: {
    fecha: string;
    hora: string;
    producto: string;
    categoria: Categoria;
    cantidad: number;
    unidad: Unidad;
    precioUnitario: number;
    total: number;
    tiendaNombre?: string;
    tiendaTel?: string;
  }
): Promise<void> {
  const path = `users/${uid}/compras`;
  try {
    await addDoc(collection(db, 'users', uid, 'compras'), {
      ownerId: uid,
      fecha: safeFecha(input.fecha),
      hora: safeHora(input.hora),
      producto: clampStr(input.producto, FIELD_LIMITS.productoMax) || 'Compra',
      categoria: safeCategoria(input.categoria),
      cantidad: clampNum(input.cantidad, 0.001, FIELD_LIMITS.maxQty, 3),
      unidad: safeUnidad(input.unidad),
      precioUnitario: clampNum(input.precioUnitario, 0, FIELD_LIMITS.maxPrice),
      total: clampNum(input.total, 0, FIELD_LIMITS.maxMoney),
      tiendaNombre: clampStr(input.tiendaNombre || '', FIELD_LIMITS.tiendaNombreMax),
      tiendaTel: clampStr(input.tiendaTel || '', FIELD_LIMITS.tiendaTelMax),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCompra(uid: string, compraId: string): Promise<void> {
  const path = `users/${uid}/compras/${compraId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'compras', compraId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// === GASTOS GENERALES ===
export async function addGastoGeneral(
  uid: string,
  input: { detalle: string; urgencia: Urgencia; total: number; fecha?: string; hora?: string }
): Promise<void> {
  const path = `users/${uid}/gastosGenerales`;
  const fh = ahora();
  try {
    await addDoc(collection(db, 'users', uid, 'gastosGenerales'), {
      ownerId: uid,
      fecha: safeFecha(input.fecha || fh.fecha),
      hora: safeHora(input.hora || fh.hora),
      detalle: clampStr(input.detalle, FIELD_LIMITS.detalleMax) || 'Gasto',
      urgencia: safeUrgencia(input.urgencia),
      total: clampNum(input.total, 0.01, FIELD_LIMITS.maxMoney),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteGastoGeneral(uid: string, gastoId: string): Promise<void> {
  const path = `users/${uid}/gastosGenerales/${gastoId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'gastosGenerales', gastoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// === LISTA TIENDA ===
export async function addListaItem(uid: string, nombre: string, tengo = false): Promise<void> {
  const path = `users/${uid}/listaTienda`;
  try {
    await addDoc(collection(db, 'users', uid, 'listaTienda'), {
      ownerId: uid,
      nombre: clampStr(nombre, FIELD_LIMITS.nombreMax) || 'Artículo',
      tengo: Boolean(tengo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleListaItem(uid: string, itemId: string, nextTengo: boolean): Promise<void> {
  const path = `users/${uid}/listaTienda/${itemId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'listaTienda', itemId), {
      tengo: Boolean(nextTengo),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteListaItem(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/listaTienda/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'listaTienda', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addMultipleListaItems(uid: string, names: string[]): Promise<void> {
  if (!names.length) return;
  const path = `users/${uid}/listaTienda (batch)`;
  try {
    const batch = writeBatch(db);
    const ts = serverTimestamp();
    for (const raw of names.slice(0, 50)) {
      const clean = clampStr(raw, FIELD_LIMITS.nombreMax);
      if (!clean) continue;
      const ref = doc(collection(db, 'users', uid, 'listaTienda'));
      batch.set(ref, {
        ownerId: uid,
        nombre: clean,
        tengo: false,
        createdAt: ts,
        updatedAt: ts,
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// === CARRITO ===
export async function addCarritoItem(
  uid: string,
  input: {
    producto: string;
    categoria: Categoria;
    cantidad: number;
    unidad: Unidad;
    precioUnitario: number;
    total: number;
    tiendaNombre?: string;
    tiendaTel?: string;
  }
): Promise<void> {
  const path = `users/${uid}/carrito`;
  try {
    await addDoc(collection(db, 'users', uid, 'carrito'), {
      ownerId: uid,
      producto: clampStr(input.producto, FIELD_LIMITS.productoMax) || 'Producto',
      categoria: safeCategoria(input.categoria),
      cantidad: clampNum(input.cantidad, 0.001, FIELD_LIMITS.maxQty, 3),
      unidad: safeUnidad(input.unidad),
      precioUnitario: clampNum(input.precioUnitario, 0, FIELD_LIMITS.maxPrice),
      total: clampNum(input.total, 0, FIELD_LIMITS.maxMoney),
      tiendaNombre: clampStr(input.tiendaNombre || '', FIELD_LIMITS.tiendaNombreMax),
      tiendaTel: clampStr(input.tiendaTel || '', FIELD_LIMITS.tiendaTelMax),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCarritoItem(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/carrito/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'carrito', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function vaciarCarritoDb(uid: string, items: CarritoItem[]): Promise<void> {
  if (!items.length) return;
  const path = `users/${uid}/carrito (clear)`;
  try {
    const batch = writeBatch(db);
    for (const item of items.slice(0, 100)) {
      batch.delete(doc(db, 'users', uid, 'carrito', item.id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function finalizarCarritoDb(
  uid: string,
  items: CarritoItem[],
  fecha: string,
  hora: string
): Promise<void> {
  if (!items.length) return;
  const path = `users/${uid}/compras (checkout)`;
  const f = safeFecha(fecha);
  const h = safeHora(hora);
  try {
    const batch = writeBatch(db);
    const ts = serverTimestamp();
    for (const item of items.slice(0, 50)) {
      const compraRef = doc(collection(db, 'users', uid, 'compras'));
      batch.set(compraRef, {
        ownerId: uid,
        fecha: f,
        hora: h,
        producto: clampStr(item.producto, FIELD_LIMITS.productoMax) || 'Producto',
        categoria: safeCategoria(item.categoria),
        cantidad: clampNum(item.cantidad, 0.001, FIELD_LIMITS.maxQty, 3),
        unidad: safeUnidad(item.unidad),
        precioUnitario: clampNum(item.precioUnitario, 0, FIELD_LIMITS.maxPrice),
        total: clampNum(item.total, 0, FIELD_LIMITS.maxMoney),
        tiendaNombre: clampStr(item.tiendaNombre || '', FIELD_LIMITS.tiendaNombreMax),
        tiendaTel: clampStr(item.tiendaTel || '', FIELD_LIMITS.tiendaTelMax),
        createdAt: ts,
      });
      batch.delete(doc(db, 'users', uid, 'carrito', item.id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// === CHAT (ORVEN IA) ===
export async function addChatMessage(uid: string, role: 'user' | 'ai', text: string): Promise<void> {
  const path = `users/${uid}/chat`;
  try {
    await addDoc(collection(db, 'users', uid, 'chat'), {
      ownerId: uid,
      role,
      text: clampStr(text, FIELD_LIMITS.chatTextMax) || ' ',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// === RESET & IMPORT ===
async function deleteCollectionBounded(uid: string, sub: string): Promise<void> {
  const path = `users/${uid}/${sub}`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, sub), limit(200)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function resetAllUserData(uid: string): Promise<void> {
  await Promise.all([
    deleteCollectionBounded(uid, 'compras'),
    deleteCollectionBounded(uid, 'gastosGenerales'),
    deleteCollectionBounded(uid, 'carrito'),
    deleteCollectionBounded(uid, 'productos'),
    deleteCollectionBounded(uid, 'listaTienda'),
    deleteCollectionBounded(uid, 'chat'),
  ]);
  await updateUserBudgetConfig(uid, {
    moneda: '$',
    presupuesto: 0,
    semanas: [0, 0, 0, 0],
    semanaActiva: 0,
    deuda: 0,
    alertaPct: 80,
  });
  await seedInitialUserData(uid);
}

export async function importBackupToFirestore(uid: string, email: string, data: BackupPayload): Promise<void> {
  if (data.config) {
    const sems = Array.isArray(data.config.semanas) ? data.config.semanas : [0, 0, 0, 0];
    await updateUserBudgetConfig(uid, {
      moneda: safeMoneda(data.config.moneda),
      presupuesto: Number(data.config.presupuesto || 0),
      semanas: [
        Number(sems[0] || 0),
        Number(sems[1] || 0),
        Number(sems[2] || 0),
        Number(sems[3] || 0),
      ],
      semanaActiva: Number(data.config.semanaActiva || 0),
      deuda: Number(data.config.deuda || 0),
      alertaPct: Number(data.config.alertaPct || 80),
    });
    if (Array.isArray(data.config.sosTelefonos)) {
      await saveSosTelefonos(uid, email, data.config.sosTelefonos);
    }
  }

  const ts = serverTimestamp();
  const path = `users/${uid} (import)`;
  try {
    const batch = writeBatch(db);
    let opCount = 0;

    for (const p of (data.productos || []).slice(0, 40)) {
      const ref = doc(collection(db, 'users', uid, 'productos'));
      batch.set(ref, {
        ownerId: uid,
        codigo: clampStr(p.codigo || 'PROD', FIELD_LIMITS.codigoMax).toUpperCase() || 'PROD',
        nombre: clampStr(p.nombre || 'Producto', FIELD_LIMITS.nombreMax) || 'Producto',
        categoria: safeCategoria(p.categoria),
        unidad: safeUnidad(p.unidad),
        precio: clampNum(p.precio, 0, FIELD_LIMITS.maxPrice),
        createdAt: ts,
        updatedAt: ts,
      });
      opCount++;
    }

    for (const c of (data.compras || []).slice(0, 60)) {
      const ref = doc(collection(db, 'users', uid, 'compras'));
      batch.set(ref, {
        ownerId: uid,
        fecha: safeFecha(c.fecha),
        hora: safeHora(c.hora),
        producto: clampStr(c.producto || 'Compra', FIELD_LIMITS.productoMax) || 'Compra',
        categoria: safeCategoria(c.categoria),
        cantidad: clampNum(c.cantidad || 1, 0.001, FIELD_LIMITS.maxQty, 3),
        unidad: safeUnidad(c.unidad),
        precioUnitario: clampNum(c.precioUnitario || c.total || 0, 0, FIELD_LIMITS.maxPrice),
        total: clampNum(c.total || 0, 0, FIELD_LIMITS.maxMoney),
        tiendaNombre: clampStr(c.tiendaNombre || '', FIELD_LIMITS.tiendaNombreMax),
        tiendaTel: clampStr(c.tiendaTel || '', FIELD_LIMITS.tiendaTelMax),
        createdAt: ts,
      });
      opCount++;
    }

    for (const g of (data.gastosGenerales || []).slice(0, 40)) {
      const ref = doc(collection(db, 'users', uid, 'gastosGenerales'));
      batch.set(ref, {
        ownerId: uid,
        fecha: safeFecha(g.fecha),
        hora: safeHora(g.hora),
        detalle: clampStr(g.detalle || 'Gasto', FIELD_LIMITS.detalleMax) || 'Gasto',
        urgencia: safeUrgencia(g.urgencia),
        total: clampNum(g.total || 0.01, 0.01, FIELD_LIMITS.maxMoney),
        createdAt: ts,
      });
      opCount++;
    }

    for (const i of (data.listaTienda || []).slice(0, 40)) {
      const ref = doc(collection(db, 'users', uid, 'listaTienda'));
      batch.set(ref, {
        ownerId: uid,
        nombre: clampStr(i.nombre || 'Artículo', FIELD_LIMITS.nombreMax) || 'Artículo',
        tengo: Boolean(i.tengo),
        createdAt: ts,
        updatedAt: ts,
      });
      opCount++;
    }

    if (opCount > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// === ADMIN ===
export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(50)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export type AdminUserAction =
  | { type: 'approve_trial'; days: number }
  | { type: 'approve_month'; tier?: PlanTier }
  | { type: 'set_tier'; tier: PlanTier }
  | { type: 'block' }
  | { type: 'reject' }
  | { type: 'release_device' }
  | { type: 'ai_approve_month' }
  | { type: 'ai_set_free' }
  | { type: 'ai_set_blocked' }
  | { type: 'ai_set_inherit' };

export async function adminUpdateUserSubscription(
  targetUid: string,
  action: AdminUserAction
): Promise<void> {
  const path = `users/${targetUid}`;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (action.type === 'approve_trial') {
    const days = Math.min(FIELD_LIMITS.trialDaysMax, Math.max(FIELD_LIMITS.trialDaysMin, Math.round(action.days)));
    updateData.accessStatus = 'approved';
    updateData.planType = 'trial';
    updateData.paid = false;
    updateData.paidUntil = null;
    updateData.trialDays = days;
    updateData.trialExpiresAt = Timestamp.fromMillis(Date.now() + days * 86_400_000);
  } else if (action.type === 'approve_month') {
    updateData.accessStatus = 'approved';
    updateData.planType = 'paid_month';
    updateData.paid = true;
    updateData.paidUntil = Timestamp.fromMillis(Date.now() + 30 * 86_400_000);
    if (action.tier) {
      updateData.planTier = action.tier;
    }
  } else if (action.type === 'set_tier') {
    updateData.planTier = action.tier;
  } else if (action.type === 'block') {
    updateData.accessStatus = 'blocked';
    updateData.paid = false;
    updateData.activeDeviceId = '';
    updateData.activeDeviceLabel = '';
    updateData.activeDeviceAt = null;
    updateData.forceLogoutAt = serverTimestamp();
  } else if (action.type === 'reject') {
    updateData.accessStatus = 'rejected';
    updateData.paid = false;
    updateData.activeDeviceId = '';
    updateData.activeDeviceLabel = '';
    updateData.activeDeviceAt = null;
    updateData.forceLogoutAt = serverTimestamp();
  } else if (action.type === 'release_device') {
    updateData.activeDeviceId = '';
    updateData.activeDeviceLabel = '';
    updateData.activeDeviceAt = null;
    updateData.forceLogoutAt = serverTimestamp();
  } else if (action.type === 'ai_approve_month') {
    updateData.aiMode = 'paid';
    updateData.aiPaidUntil = Timestamp.fromMillis(Date.now() + 30 * 86_400_000);
    updateData.aiAccessStatus = 'approved';
  } else if (action.type === 'ai_set_free') {
    updateData.aiMode = 'free';
    updateData.aiPaidUntil = null;
    updateData.aiAccessStatus = 'approved';
  } else if (action.type === 'ai_set_blocked') {
    updateData.aiMode = 'blocked';
    updateData.aiPaidUntil = null;
    updateData.aiAccessStatus = 'none';
  } else if (action.type === 'ai_set_inherit') {
    updateData.aiMode = 'inherit';
    updateData.aiPaidUntil = null;
    updateData.aiAccessStatus = 'none';
  }

  try {
    await updateDoc(doc(db, 'users', targetUid), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminDeleteUserAccount(targetUid: string): Promise<void> {
  // Delete isolated private docs first (ignore missing docs)
  const privateIds = ['info', 'receipt', 'ai_receipt'] as const;
  await Promise.all(
    privateIds.map(async (docId) => {
      try {
        await deleteDoc(doc(db, 'users', targetUid, 'private', docId));
      } catch (err) {
        console.warn(`delete private/${docId} skipped:`, err);
      }
    })
  );

  // Delete main profile doc (triggers automatic sign-out on any active client session)
  const path = `users/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'users', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adminSendWarning(
  targetUid: string,
  message: string,
  severity: WarningSeverity = 'warning'
): Promise<void> {
  const path = `users/${targetUid}`;
  const cleanMsg = clampStr(message, 400);
  const safeSeverity: WarningSeverity =
    severity === 'info' || severity === 'urgent' ? severity : 'warning';
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      adminWarningText: cleanMsg,
      adminWarningSeverity: safeSeverity,
      adminWarningAt: serverTimestamp(),
      adminWarningSeenAt: null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminClearWarning(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      adminWarningText: '',
      adminWarningAt: null,
      adminWarningSeenAt: null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function acknowledgeAdminWarning(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      adminWarningSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminRevokeAiForUnpaidUsers(targetUids: string[]): Promise<number> {
  if (!targetUids.length) return 0;
  let count = 0;
  const results = await Promise.allSettled(
    targetUids.map((targetUid) =>
      updateDoc(doc(db, 'users', targetUid), {
        aiMode: 'blocked',
        aiPaidUntil: null,
        aiAccessStatus: 'none',
        updatedAt: serverTimestamp(),
      })
    )
  );
  for (const r of results) {
    if (r.status === 'fulfilled') count++;
    else console.warn('adminRevokeAiForUnpaidUsers item failed:', r.reason);
  }
  return count;
}

// === ACTIVITY LOGS (ADMIN SECURITY AUDIT) ===
export async function logUserActivity(
  uid: string,
  displayName: string,
  action: ActivityAction,
  detail: string,
  suspicious = false
): Promise<void> {
  if (!uid) return;
  try {
    await addDoc(collection(db, 'activityLogs'), {
      uid: clampStr(uid, FIELD_LIMITS.idMax),
      displayName: clampStr(displayName || 'Usuario', FIELD_LIMITS.displayNameMax),
      action,
      detail: clampStr(detail, 240),
      deviceLabel: clampStr(getDeviceLabel(), FIELD_LIMITS.deviceLabelMax),
      suspicious: Boolean(suspicious),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking audit log — never interrupt user actions
    console.warn('logUserActivity skipped:', err);
  }
}

export async function listActivityLogsAdmin(maxRows = 120): Promise<ActivityLog[]> {
  const path = 'activityLogs';
  try {
    const snap = await getDocs(query(collection(db, 'activityLogs'), limit(maxRows)));
    const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }));
    return rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteActivityLogAdmin(logId: string): Promise<void> {
  const path = `activityLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'activityLogs', logId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// === ORVEN IA TRAINING (ADMIN STUDIO) ===
export const DEFAULT_AI_TRAINING: Omit<AiTrainingConfig, 'updatedAt'> = {
  enabled: true,
  voiceStyle: 'amigable',
  systemPrompt: '',
  welcomeMessage: '',
};

const VALID_VOICE_STYLES: AiTrainingVoiceStyle[] = [
  'amigable',
  'profesional',
  'directa',
  'motivadora',
];
const VALID_TRAINING_CATS: AiTrainingCategory[] = [
  'general',
  'precios',
  'reglas',
  'soporte',
  'comandos',
];

function safeVoiceStyle(v: unknown): AiTrainingVoiceStyle {
  return VALID_VOICE_STYLES.includes(v as AiTrainingVoiceStyle)
    ? (v as AiTrainingVoiceStyle)
    : 'amigable';
}

function safeTrainingCat(c: unknown): AiTrainingCategory {
  return VALID_TRAINING_CATS.includes(c as AiTrainingCategory)
    ? (c as AiTrainingCategory)
    : 'general';
}

export async function getAiTrainingConfig(): Promise<AiTrainingConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'ai_training'));
    return snap.exists() ? (snap.data() as AiTrainingConfig) : null;
  } catch (err) {
    console.warn('getAiTrainingConfig warning:', err);
    return null;
  }
}

export async function saveAiTrainingConfig(input: {
  enabled: boolean;
  voiceStyle: AiTrainingVoiceStyle;
  systemPrompt: string;
  welcomeMessage: string;
}): Promise<void> {
  const path = 'settings/ai_training';
  const payload = {
    enabled: Boolean(input.enabled),
    voiceStyle: safeVoiceStyle(input.voiceStyle),
    systemPrompt: clampStr(input.systemPrompt, 1500),
    welcomeMessage: clampStr(input.welcomeMessage, 400),
    updatedAt: serverTimestamp(),
  };
  try {
    const ref = doc(db, 'settings', 'ai_training');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listAiTrainingExamples(maxRows = 60): Promise<AiTrainingExample[]> {
  try {
    const snap = await getDocs(query(collection(db, 'aiExamples'), limit(maxRows)));
    const rows = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AiTrainingExample, 'id'>),
    }));
    return rows.sort(
      (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
    );
  } catch (err) {
    console.warn('listAiTrainingExamples warning:', err);
    return [];
  }
}

export async function addAiTrainingExample(input: {
  categoria: AiTrainingCategory;
  pregunta: string;
  respuesta: string;
  enabled?: boolean;
}): Promise<string | null> {
  const path = 'aiExamples';
  const ts = serverTimestamp();
  try {
    const ref = await addDoc(collection(db, 'aiExamples'), {
      categoria: safeTrainingCat(input.categoria),
      pregunta: clampStr(input.pregunta, 240),
      respuesta: clampStr(input.respuesta, 600),
      enabled: input.enabled !== false,
      createdAt: ts,
      updatedAt: ts,
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    return null;
  }
}

export async function updateAiTrainingExample(
  exampleId: string,
  patch: Partial<{
    categoria: AiTrainingCategory;
    pregunta: string;
    respuesta: string;
    enabled: boolean;
  }>
): Promise<void> {
  const path = `aiExamples/${exampleId}`;
  const updateData: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.categoria !== undefined) updateData.categoria = safeTrainingCat(patch.categoria);
  if (patch.pregunta !== undefined) updateData.pregunta = clampStr(patch.pregunta, 240);
  if (patch.respuesta !== undefined) updateData.respuesta = clampStr(patch.respuesta, 600);
  if (patch.enabled !== undefined) updateData.enabled = Boolean(patch.enabled);
  try {
    await updateDoc(doc(db, 'aiExamples', exampleId), updateData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAiTrainingExample(exampleId: string): Promise<void> {
  const path = `aiExamples/${exampleId}`;
  try {
    await deleteDoc(doc(db, 'aiExamples', exampleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

const STYLE_INSTRUCTIONS: Record<AiTrainingVoiceStyle, string> = {
  amigable: 'Tono cálido, cercano y amable en español cotidiano.',
  profesional: 'Tono claro, respetuoso y preciso como un asesor financiero.',
  directa: 'Respuestas ultra cortas, directas al grano y sin rodeos.',
  motivadora: 'Tono positivo y motivador que felicita el buen ahorro.',
};

export function buildTrainingPromptText(
  config: Pick<AiTrainingConfig, 'enabled' | 'voiceStyle' | 'systemPrompt'> | null | undefined,
  examples: Array<Pick<AiTrainingExample, 'categoria' | 'pregunta' | 'respuesta' | 'enabled'>>
): string {
  if (!config || !config.enabled) return '';
  const parts: string[] = [];
  parts.push(`Estilo de voz: ${STYLE_INSTRUCTIONS[safeVoiceStyle(config.voiceStyle)]}`);
  if (config.systemPrompt.trim()) {
    parts.push(`Instrucciones del administrador:\n${config.systemPrompt.trim().slice(0, 1500)}`);
  }
  const activeExamples = examples.filter(
    (e) => e.enabled && e.pregunta.trim() && e.respuesta.trim()
  );
  if (activeExamples.length > 0) {
    const qaLines = activeExamples
      .slice(0, 30)
      .map(
        (e) =>
          `[${e.categoria}] P: ${e.pregunta.trim().slice(0, 180)} -> R: ${e.respuesta.trim().slice(0, 350)}`
      )
      .join('\n');
    parts.push(`Conocimiento y respuestas entrenadas:\n${qaLines}`);
  }
  return parts.join('\n\n').slice(0, 3200);
}
