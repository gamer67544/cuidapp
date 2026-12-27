import type { Timestamp } from 'firebase/firestore';

export const ADMIN_EMAIL = 'gamerprostudiosmaker@gmail.com';

export const FIELD_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  displayNameMax: 80,
  emailMax: 120,
  codigoMax: 30,
  nombreMax: 100,
  productoMax: 120,
  detalleMax: 120,
  tiendaNombreMax: 100,
  tiendaTelMax: 25,
  sosTelMax: 20,
  sosEmailMax: 120,
  sosMensajeMax: 400,
  sosMaxItems: 3,
  deviceIdMax: 64,
  deviceLabelMax: 80,
  receiptFileNameMax: 120,
  receiptMimeMax: 40,
  receiptDataMax: 260_000,
  receiptNoteMax: 300,
  chatTextMax: 1500,
  fechaPattern: /^\d{4}-\d{2}-\d{2}$/,
  horaPattern: /^\d{2}:\d{2}$/,
  maxMoney: 10_000_000,
  maxPrice: 1_000_000,
  maxQty: 100_000,
  trialDaysMin: 1,
  trialDaysMax: 90,
} as const;

export type Categoria = 'comida' | 'hogar' | 'hormiga';
export type Unidad = 'kg' | 'lb' | 'g' | 'lt' | 'ml' | 'und';
export type Urgencia = 'muy_alta' | 'alta' | 'baja' | 'muy_baja';
export type Moneda = '$' | 'S/' | 'COP $' | 'MXN $';
export type UserRole = 'client' | 'admin';
export type AccessStatus = 'pending' | 'approved' | 'rejected' | 'blocked';
export type PlanType = 'none' | 'trial' | 'paid_month';
export type PlanTier = 'pro' | 'plus' | 'ultra';
export type AiMode = 'inherit' | 'free' | 'paid' | 'blocked';
export type AiAccessStatus = 'none' | 'pending' | 'approved';
export type WarningSeverity = 'info' | 'warning' | 'urgent';
export type AiTrainingVoiceStyle = 'amigable' | 'profesional' | 'directa' | 'motivadora';
export type AiTrainingCategory = 'general' | 'precios' | 'reglas' | 'soporte' | 'comandos';

export interface AiTrainingConfig {
  enabled: boolean;
  voiceStyle: AiTrainingVoiceStyle;
  systemPrompt: string;
  welcomeMessage: string;
  updatedAt: Timestamp | null;
}

export interface AiTrainingExample {
  id: string;
  categoria: AiTrainingCategory;
  pregunta: string;
  respuesta: string;
  enabled: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ActivityAction =
  | 'login'
  | 'logout'
  | 'forced_logout'
  | 'device_conflict'
  | 'open_section'
  | 'orven_query'
  | 'orven_blocked'
  | 'purchase_added'
  | 'expense_added'
  | 'product_added'
  | 'cart_checkout'
  | 'receipt_submitted'
  | 'ai_receipt_submitted'
  | 'notfall_opened'
  | 'warning_seen'
  | 'export_backup'
  | 'reset_data';

export interface ActivityLog {
  id: string;
  uid: string;
  displayName: string;
  action: ActivityAction;
  detail: string;
  deviceLabel: string;
  suspicious: boolean;
  createdAt: Timestamp | null;
}

export interface AppPricingSettings {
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
  updatedAt: Timestamp | null;
}

export type SectionId =
  | 'analisis'
  | 'general'
  | 'compras'
  | 'comparar'
  | 'comidas'
  | 'presupuesto'
  | 'servicios'
  | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  accessStatus?: AccessStatus;
  planType?: PlanType;
  planTier?: PlanTier;
  paid: boolean;
  paidUntil?: Timestamp | null;
  trialDays: number;
  trialExpiresAt: Timestamp | null;
  hasReceipt?: boolean;
  activeDeviceId?: string;
  activeDeviceLabel?: string;
  activeDeviceAt?: Timestamp | null;
  forceLogoutAt?: Timestamp | null;
  aiMode?: AiMode;
  aiPaidUntil?: Timestamp | null;
  aiHasReceipt?: boolean;
  aiAccessStatus?: AiAccessStatus;
  adminWarningText?: string;
  adminWarningSeverity?: WarningSeverity;
  adminWarningAt?: Timestamp | null;
  adminWarningSeenAt?: Timestamp | null;
  moneda: Moneda;
  presupuesto: number;
  semanas: [number, number, number, number];
  semanaActiva: number;
  deuda: number;
  alertaPct: number;
  seeded: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  sosTelefonos: string[];
  sosEmails?: string[];
  sosMensaje?: string;
  updatedAt: Timestamp | null;
}

export interface UserReceipt {
  uid: string;
  fileName: string;
  mimeType: string;
  receiptData: string;
  note: string;
  submittedAt: Timestamp | null;
}

export interface Producto {
  id: string;
  ownerId: string;
  codigo: string;
  nombre: string;
  categoria: Categoria;
  unidad: Unidad;
  precio: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Compra {
  id: string;
  ownerId: string;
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
  createdAt: Timestamp | null;
}

export interface GastoGeneral {
  id: string;
  ownerId: string;
  fecha: string;
  hora: string;
  detalle: string;
  urgencia: Urgencia;
  total: number;
  createdAt: Timestamp | null;
}

export interface ListaTiendaItem {
  id: string;
  ownerId: string;
  nombre: string;
  tengo: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CarritoItem {
  id: string;
  ownerId: string;
  producto: string;
  categoria: Categoria;
  cantidad: number;
  unidad: Unidad;
  precioUnitario: number;
  total: number;
  tiendaNombre: string;
  tiendaTel: string;
  createdAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'ai';
  text: string;
  createdAt: Timestamp | null;
}

export type OrvenActionType =
  | 'add_producto'
  | 'add_carrito'
  | 'add_compra'
  | 'add_lista'
  | 'add_gasto_general'
  | 'finalizar_carrito';

export interface OrvenAction {
  type: OrvenActionType;
  nombre?: string;
  codigo?: string;
  categoria?: Categoria;
  unidad?: Unidad;
  cantidad?: number;
  precio?: number;
  total?: number;
  urgencia?: Urgencia;
}

export interface BackupPayload {
  config: {
    moneda: Moneda;
    presupuesto: number;
    semanas: number[];
    semanaActiva: number;
    deuda: number;
    alertaPct: number;
    sosTelefonos?: string[];
  };
  productos: Array<{
    codigo: string;
    nombre: string;
    categoria: Categoria;
    unidad: Unidad;
    precio: number;
  }>;
  compras: Array<{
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
  }>;
  gastosGenerales: Array<{
    fecha: string;
    hora: string;
    detalle: string;
    urgencia: Urgencia;
    total: number;
  }>;
  listaTienda: Array<{
    nombre: string;
    tengo: boolean;
  }>;
}
