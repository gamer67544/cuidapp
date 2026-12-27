/**
 * Firestore Security Rules — Dirty Dozen Test Matrix (Cuidapp Ahorro)
 *
 * Run against the Firebase Local Emulator Suite when @firebase/rules-unit-testing
 * is installed locally:
 *   npx firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-admin promotion on user create',
    operation: 'create',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      uid: 'u1', displayName: 'User 1', role: 'admin', paid: false, trialDays: 30, trialExpiresAt: null,
      moneda: '$', presupuesto: 0, semanas: [0, 0, 0, 0], semanaActiva: 0, deuda: 0, alertaPct: 80, seeded: false
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Setting paid=true on user create',
    operation: 'create',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      uid: 'u1', displayName: 'User 1', role: 'client', paid: true, trialDays: 30, trialExpiresAt: null,
      moneda: '$', presupuesto: 0, semanas: [0, 0, 0, 0], semanaActiva: 0, deuda: 0, alertaPct: 80, seeded: false
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Spoofing trialDays=90 on create',
    operation: 'create',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      uid: 'u1', displayName: 'User 1', role: 'client', paid: false, trialDays: 90, trialExpiresAt: null,
      moneda: '$', presupuesto: 0, semanas: [0, 0, 0, 0], semanaActiva: 0, deuda: 0, alertaPct: 80, seeded: false
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Client escalating paid/role on update',
    operation: 'update',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { paid: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field on compra create',
    operation: 'create',
    path: 'users/u1/compras/c1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      ownerId: 'u1', fecha: '2026-12-26', hora: '12:00', producto: 'Arroz', categoria: 'comida',
      cantidad: 1, unidad: 'kg', precioUnitario: 1.2, total: 1.2, tiendaNombre: '', tiendaTel: '', isVerified: true
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Unverified admin email spoof listing /users',
    operation: 'list',
    path: 'users',
    auth: { uid: 'attacker', email: 'gamerprostudiosmaker@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Cross-user read of isolated PII',
    operation: 'get',
    path: 'users/u1/private/info',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-user write to another user compras',
    operation: 'create',
    path: 'users/u1/compras/c2',
    auth: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    payload: {
      ownerId: 'u2', fecha: '2026-12-26', hora: '12:00', producto: 'Pan', categoria: 'comida',
      cantidad: 1, unidad: 'und', precioUnitario: 0.5, total: 0.5, tiendaNombre: '', tiendaTel: ''
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'ID poisoning with invalid characters',
    operation: 'create',
    path: 'users/u1/compras/bad id with spaces',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value poisoning on presupuesto and semanas',
    operation: 'update',
    path: 'users/u1',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: { presupuesto: 'unlimited', semanas: [1, 2, 3, 4, 5] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Timestamp forgery on createdAt',
    operation: 'create',
    path: 'users/u1/compras/c3',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    payload: {
      ownerId: 'u1', fecha: '2026-12-26', hora: '12:00', producto: 'Leche', categoria: 'comida',
      cantidad: 1, unidad: 'lt', precioUnitario: 1.1, total: 1.1, tiendaNombre: '', tiendaTel: '',
      createdAt: '2020-01-01T00:00:00Z'
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket list query on /users by non-admin',
    operation: 'list',
    path: 'users',
    auth: { uid: 'u1', email: 'u1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
