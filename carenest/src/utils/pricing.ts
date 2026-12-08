import { PromoOffer, StoreOfferSettings } from '../types';
import { resolveNepalDeliveryZone } from './nepalZones';

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isPromoExpired(promo: PromoOffer, todayIso = getTodayIsoDate()): boolean {
  if (!promo.expiresAt || !promo.expiresAt.trim()) return false;
  return promo.expiresAt.trim() < todayIso;
}

export function isPromoAtUsageLimit(promo: PromoOffer): boolean {
  if (typeof promo.usageLimit !== 'number' || promo.usageLimit <= 0) return false;
  return promo.redemptionCount >= promo.usageLimit;
}

export function formatPromoBenefitLabel(promo: PromoOffer): string {
  if (promo.discountType === 'percentage') {
    return `${promo.discountValue}% Off`;
  }
  if (promo.discountType === 'flat_npr') {
    return `NPR ${promo.discountValue.toLocaleString()} Off`;
  }
  return 'Free Nepal Delivery';
}

export function validatePromoCode(
  rawCode: string,
  subtotalNpr: number,
  promoOffers: PromoOffer[]
): { promo?: PromoOffer; error?: string } {
  const cleanCode = rawCode.trim().toUpperCase();
  if (!cleanCode) {
    return { error: 'Enter a promo or referral code.' };
  }

  const matched = promoOffers.find(
    (p) => p.code.trim().toUpperCase() === cleanCode
  );
  if (!matched) {
    return { error: 'Promo or referral code not recognized or inactive.' };
  }
  if (!matched.active) {
    return { error: `Promo code ${matched.code} is currently paused by CareNest.` };
  }
  if (isPromoExpired(matched)) {
    return { error: `Promo code ${matched.code} expired on ${matched.expiresAt}.` };
  }
  if (isPromoAtUsageLimit(matched)) {
    return { error: `Promo code ${matched.code} has reached its redemption limit.` };
  }
  if (subtotalNpr > 0 && subtotalNpr < matched.minSubtotalNpr) {
    return {
      error: `${matched.code} requires a minimum subtotal of NPR ${matched.minSubtotalNpr.toLocaleString()} (add NPR ${(matched.minSubtotalNpr - subtotalNpr).toLocaleString()} more).`,
    };
  }

  return { promo: matched };
}

export interface CalculatedCartPricing {
  subtotalNpr: number;
  discountNpr: number;
  discountLabel: string;
  appliedPromo?: PromoOffer;
  promoError?: string;
  appliedType: 'promo' | 'affiliate' | 'none';
  baseDeliveryFeeNpr: number;
  deliveryFeeNpr: number;
  deliveryZoneLabel: string;
  courierChannel: string;
  deliveryEtaLabel: string;
  freeDeliveryUnlocked: boolean;
  freeDeliveryWaivedByPromo: boolean;
  freeGiftUnlocked: boolean;
  totalNpr: number;
}

export function calculateCartPricing(params: {
  subtotalNpr: number;
  city?: string;
  activePromoCode?: string;
  activeAffiliateCode?: string;
  promoOffers: PromoOffer[];
  offerSettings: StoreOfferSettings;
}): CalculatedCartPricing {
  const subtotal = Math.max(0, Math.round(params.subtotalNpr));
  const settings = params.offerSettings;
  const freeGiftUnlocked =
    subtotal > 0 &&
    (settings.freeGiftThresholdNpr <= 0 || subtotal >= settings.freeGiftThresholdNpr);

  const freeDeliveryThreshold = Math.max(0, settings.freeDeliveryThresholdNpr);
  const zoneInfo = resolveNepalDeliveryZone(params.city, settings);
  const standardDeliveryFee = params.city
    ? zoneInfo.feeNpr
    : Math.max(0, Math.round(settings.deliveryFeeNpr));
  const meetsDeliveryThreshold =
    subtotal > 0 &&
    (freeDeliveryThreshold === 0 || subtotal >= freeDeliveryThreshold);

  let discountNpr = 0;
  let discountLabel = '';
  let appliedPromo: PromoOffer | undefined;
  let promoError: string | undefined;
  let appliedType: 'promo' | 'affiliate' | 'none' = 'none';
  let freeDeliveryWaivedByPromo = false;

  if (params.activePromoCode && params.activePromoCode.trim()) {
    const check = validatePromoCode(
      params.activePromoCode,
      subtotal,
      params.promoOffers
    );
    if (check.promo) {
      appliedPromo = check.promo;
      appliedType = 'promo';
      if (check.promo.discountType === 'percentage') {
        const pct = Math.min(99, Math.max(0, check.promo.discountValue));
        discountNpr = Math.min(subtotal, Math.round(subtotal * (pct / 100)));
        discountLabel = `Promo ${check.promo.code} (${pct}% Off)`;
      } else if (check.promo.discountType === 'flat_npr') {
        discountNpr = Math.min(subtotal, Math.max(0, Math.round(check.promo.discountValue)));
        discountLabel = `Promo ${check.promo.code} (Flat NPR ${check.promo.discountValue.toLocaleString()} Off)`;
      } else if (check.promo.discountType === 'free_shipping') {
        freeDeliveryWaivedByPromo = true;
        discountNpr = 0;
        discountLabel = `Promo ${check.promo.code} (Free Delivery)`;
      }
    } else {
      promoError = check.error;
    }
  } else if (params.activeAffiliateCode && params.activeAffiliateCode.trim()) {
    appliedType = 'affiliate';
    discountNpr = Math.round(subtotal * 0.1);
    discountLabel = 'Partner Link Savings (10%)';
  }

  const deliveryFeeNpr =
    subtotal === 0 || meetsDeliveryThreshold || freeDeliveryWaivedByPromo
      ? 0
      : standardDeliveryFee;

  const totalNpr = Math.max(0, subtotal - discountNpr + deliveryFeeNpr);

  return {
    subtotalNpr: subtotal,
    discountNpr,
    discountLabel,
    appliedPromo,
    promoError,
    appliedType,
    baseDeliveryFeeNpr: standardDeliveryFee,
    deliveryFeeNpr,
    deliveryZoneLabel: zoneInfo.zoneLabel,
    courierChannel: zoneInfo.courierChannel,
    deliveryEtaLabel: zoneInfo.etaLabel,
    freeDeliveryUnlocked: subtotal > 0 && deliveryFeeNpr === 0,
    freeDeliveryWaivedByPromo,
    freeGiftUnlocked,
    totalNpr,
  };
}

export function getActiveBannerPromos(promoOffers: PromoOffer[]): PromoOffer[] {
  return promoOffers.filter(
    (p) => p.active && p.showInBanner && !isPromoExpired(p) && !isPromoAtUsageLimit(p)
  );
}
