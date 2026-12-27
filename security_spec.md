# Cuidapp Ahorro — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner Isolation**: Every subcollection document (`productos`, `compras`, `gastosGenerales`, `listaTienda`, `carrito`, `chat`) MUST carry an immutable `ownerId` matching both the parent `{userId}` path wildcard and `request.auth.uid`.
2. **Master Gate**: Writes to user subcollections require the parent `/users/{userId}` document to exist.
3. **RBAC & Trial Integrity**: On user profile creation, `role` MUST be `'client'`, `paid` MUST be `false`, `trialDays` MUST be `30`, and `trialExpiresAt` MUST be `null`. Only a verified admin (`gamerprostudiosmaker@gmail.com` with `email_verified == true` OR listed in `/admins/{uid}`) may modify `role`, `paid`, `trialDays`, or `trialExpiresAt`.
4. **PII Isolation**: User email addresses and SOS phone contacts are stored exclusively in `/users/{userId}/private/info` and are readable only by the owner or a verified admin.
5. **Temporal Integrity**: `createdAt` and `updatedAt` timestamps MUST equal `request.time`.
6. **Strict Schema & Bounds**: Every write validates required/allowed keys, types, enums, regex patterns, and length/numeric bounds. Arrays are bounded (`semanas.size() == 4`, `sosTelefonos.size() <= 3`).

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Promotion (Create)**: Client creates `/users/u1` with `{ role: "admin", ... }`.
2. **Free Paid Flag (Create)**: Client creates `/users/u1` with `{ paid: true, ... }`.
3. **Extended Trial Spoof (Create)**: Client creates `/users/u1` with `{ trialDays: 90 }` or non-null `trialExpiresAt`.
4. **Privilege Escalation (Update)**: Client updates `/users/u1` changing `paid` or `role` or `trialExpiresAt`.
5. **Shadow Ghost Field (Create)**: Client creates `/users/u1/compras/c1` with an extra `{ isVerified: true }`.
6. **Unverified Admin Email Spoof**: User with `email: "gamerprostudiosmaker@gmail.com"` and `email_verified: false` tries to list `/users`.
7. **Cross-User Read (PII Leak)**: User `u2` reads `/users/u1/private/info`.
8. **Cross-User Write**: User `u2` creates `/users/u1/compras/c1` with `ownerId: "u2"`.
9. **ID Poisoning**: Client writes to `/users/u1/compras/` with an ID containing spaces or exceeding 128 characters.
10. **Value Poisoning**: Client updates `/users/u1` setting `presupuesto: "lots"` or `semanas` with 50 items.
11. **Timestamp Forgery**: Client creates `/users/u1/compras/c1` with `createdAt: "2020-01-01T00:00:00Z"`.
12. **Blanket List Query**: Unauthenticated or non-admin user runs `list` on `/users` without matching `uid == request.auth.uid`.

## 3. Verification
See `firestore.rules.test.ts` for automated rule-assertion documentation and test suite structure.
