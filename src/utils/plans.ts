import type { AppPricingSettings, PlanTier, UserProfile } from '../types';

export interface TierMeta {
  id: PlanTier;
  name: string;
  badgeClass: string;
  features: string[];
  excluded?: string[];
  hasUpdates: boolean;
  hasSupport: boolean;
  hasPrioritySupport: boolean;
  hasAi: boolean;
}

export const PLAN_TIERS: Record<PlanTier, TierMeta> = {
  pro: {
    id: 'pro',
    name: 'Pro',
    badgeClass: 'bg-slate-800 text-slate-200 border border-slate-500/45',
    features: [
      'Registro completo de compras y gastos',
      'Catálogo, lista de tienda y presupuesto',
      'Mapa GPS, NOTFALL, PDF y Excel',
    ],
    excluded: ['Sin actualizaciones automáticas', 'Sin soporte directo', 'Sin Orven IA'],
    hasUpdates: false,
    hasSupport: false,
    hasPrioritySupport: false,
    hasAi: false,
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    badgeClass: 'bg-sky-950 text-sky-200 border border-sky-400/50',
    features: [
      'Todo lo de la versión Pro',
      'Actualizaciones en tiempo real',
      'Soporte directo',
      'Orven IA con voz realista',
    ],
    hasUpdates: true,
    hasSupport: true,
    hasPrioritySupport: false,
    hasAi: true,
  },
  ultra: {
    id: 'ultra',
    name: 'Ultra',
    badgeClass: 'bg-amber-950 text-amber-200 border border-amber-400/60',
    features: [
      'Todo lo de Pro y Plus',
      'Actualizaciones en tiempo real',
      'Soporte prioritario',
      'Orven IA incluida siempre',
    ],
    hasUpdates: true,
    hasSupport: true,
    hasPrioritySupport: true,
    hasAi: true,
  },
};

export function getEffectivePlanTier(
  profile: Pick<UserProfile, 'planTier' | 'role' | 'aiMode'> | null | undefined,
  isAdmin = false
): PlanTier {
  if (isAdmin || profile?.role === 'admin') return 'ultra';
  if (profile?.planTier === 'pro' || profile?.planTier === 'plus' || profile?.planTier === 'ultra') {
    return profile.planTier;
  }
  // Legacy accounts created before planTier existed default to Pro unless AI was explicitly granted
  if (profile?.aiMode === 'free' || profile?.aiMode === 'paid') {
    return 'plus';
  }
  return 'pro';
}

export function getTierPrice(
  pricing: AppPricingSettings | null | undefined,
  tier: PlanTier
): number {
  if (!pricing) return 0;
  if (tier === 'pro') return Number(pricing.precioProMensual ?? pricing.precioPlanMensual ?? 0) || 0;
  if (tier === 'plus') return Number(pricing.precioPlusMensual ?? 0) || 0;
  return Number(pricing.precioUltraMensual ?? 0) || 0;
}

export function evaluateAiAccess(
  profile: Pick<UserProfile, 'planTier' | 'role' | 'aiMode' | 'aiPaidUntil'> | null | undefined,
  isAdmin: boolean,
  pricing: Pick<AppPricingSettings, 'cobroIaGlobal'> | null | undefined
): { allowed: boolean; reason: string; isUpgradeNeeded: boolean } {
  if (!profile) {
    return { allowed: false, reason: 'Inicia sesión para usar Orven IA.', isUpgradeNeeded: false };
  }
  if (isAdmin || profile.role === 'admin') {
    return { allowed: true, reason: '', isUpgradeNeeded: false };
  }

  const tier = getEffectivePlanTier(profile, false);
  const mode = profile.aiMode || 'inherit';

  if (mode === 'blocked') {
    return {
      allowed: false,
      reason:
        'El administrador desactivó Orven IA para tu cuenta. Adjunta un comprobante para solicitar activación o cambio a Plus/Ultra.',
      isUpgradeNeeded: false,
    };
  }
  if (mode === 'free') {
    return { allowed: true, reason: '', isUpgradeNeeded: false };
  }
  if (mode === 'paid') {
    const expMs = profile.aiPaidUntil?.toMillis?.() ?? 0;
    if (expMs > Date.now()) {
      return { allowed: true, reason: '', isUpgradeNeeded: false };
    }
    return {
      allowed: false,
      reason: 'Tu plan mensual de Orven IA ha vencido. Adjunta tu comprobante de pago para renovar.',
      isUpgradeNeeded: false,
    };
  }

  // Tier-based defaults when aiMode === 'inherit'
  if (tier === 'ultra') {
    return { allowed: true, reason: '', isUpgradeNeeded: false };
  }
  if (tier === 'pro') {
    return {
      allowed: false,
      reason:
        'Tu versión actual es Pro (solo registro). Orven IA, soporte y actualizaciones están disponibles en las versiones Plus y Ultra.',
      isUpgradeNeeded: true,
    };
  }
  // Plus: includes Orven IA unless the admin activates global AI billing mode
  if (pricing?.cobroIaGlobal) {
    return {
      allowed: false,
      reason:
        'Orven IA está en modo de pago adicional. Adjunta tu comprobante o solicita pasar a Ultra (IA incluida siempre).',
      isUpgradeNeeded: false,
    };
  }
  return { allowed: true, reason: '', isUpgradeNeeded: false };
}
