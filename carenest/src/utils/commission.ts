import {
  CreatorProductCommissionRule,
  OrderLineItem,
  Product,
} from '../types';

export interface ResolvedCommissionRate {
  effectivePct: number;
  source: 'override' | 'creator_tier' | 'product_default';
  overridePct?: number;
  creatorTierPct?: number;
  productCapPct: number;
  exceedsProductCap: boolean;
}

export function clampCommissionPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.min(99, Math.max(0, Math.round(pct * 10) / 10));
}

export function makeCommissionRuleId(
  creatorPartnerId: string,
  productId: string
): string {
  return `${creatorPartnerId.trim().toUpperCase()}__${productId.trim()}`;
}

export function findCreatorProductOverride(
  rules: CreatorProductCommissionRule[] | undefined,
  creatorPartnerId: string | undefined,
  productId: string | undefined
): CreatorProductCommissionRule | undefined {
  if (!Array.isArray(rules) || !creatorPartnerId || !productId) return undefined;
  const targetCreator = creatorPartnerId.trim().toUpperCase();
  const targetProduct = productId.trim();
  if (!targetCreator || !targetProduct) return undefined;
  return rules.find(
    (r) =>
      r.creatorPartnerId.trim().toUpperCase() === targetCreator &&
      r.productId.trim() === targetProduct
  );
}

/**
 * Resolves the effective commission % for a given creator + product pair:
 * 1. Explicit per-creator + per-product override % (if configured)
 * 2. Creator's tier/default % (when fallbackPreference === 'creator_tier') or Product default/cap %
 */
export function resolveCommissionRate(params: {
  creatorPartnerId?: string;
  creatorTierPct?: number;
  product?: Pick<Product, 'id' | 'affiliateCommissionPct'>;
  commissionRules?: CreatorProductCommissionRule[];
  fallbackPreference?: 'creator_tier' | 'product_default';
}): ResolvedCommissionRate {
  const {
    creatorPartnerId,
    creatorTierPct,
    product,
    commissionRules,
    fallbackPreference = 'creator_tier',
  } = params;

  const productCapPct = clampCommissionPct(product?.affiliateCommissionPct ?? 0);
  const override = findCreatorProductOverride(
    commissionRules,
    creatorPartnerId,
    product?.id
  );

  if (override) {
    const effectivePct = clampCommissionPct(override.commissionPct);
    return {
      effectivePct,
      source: 'override',
      overridePct: effectivePct,
      creatorTierPct:
        creatorTierPct != null ? clampCommissionPct(creatorTierPct) : undefined,
      productCapPct,
      exceedsProductCap: productCapPct > 0 && effectivePct > productCapPct,
    };
  }

  if (
    fallbackPreference === 'creator_tier' &&
    typeof creatorTierPct === 'number' &&
    Number.isFinite(creatorTierPct)
  ) {
    const tierVal = clampCommissionPct(creatorTierPct);
    return {
      effectivePct: tierVal,
      source: 'creator_tier',
      creatorTierPct: tierVal,
      productCapPct,
      exceedsProductCap: productCapPct > 0 && tierVal > productCapPct,
    };
  }

  if (product) {
    return {
      effectivePct: productCapPct,
      source: 'product_default',
      creatorTierPct:
        creatorTierPct != null ? clampCommissionPct(creatorTierPct) : undefined,
      productCapPct,
      exceedsProductCap: false,
    };
  }

  const fallbackTier = clampCommissionPct(creatorTierPct ?? 0);
  return {
    effectivePct: fallbackTier,
    source: 'creator_tier',
    creatorTierPct: fallbackTier,
    productCapPct: 0,
    exceedsProductCap: false,
  };
}

/**
 * Calculates total affiliate commission (NPR) for an order, evaluating each line item
 * with per-creator + per-product override precedence while preserving exact proportional
 * order totals when no overrides exist.
 */
export function calculateOrderAffiliateCommission(params: {
  items?: OrderLineItem[];
  products: Product[];
  subtotalNpr: number;
  totalNpr: number;
  creatorPartnerId?: string;
  creatorTierPct: number;
  commissionRules?: CreatorProductCommissionRule[];
}): number {
  const {
    items,
    products,
    subtotalNpr,
    totalNpr,
    creatorPartnerId,
    creatorTierPct,
    commissionRules,
  } = params;

  const safeTotal = Math.max(0, Number(totalNpr) || 0);
  const safeTier = clampCommissionPct(creatorTierPct);
  if (safeTotal <= 0) return 0;

  if (!Array.isArray(items) || items.length === 0) {
    return Math.round(safeTotal * (safeTier / 100));
  }

  const lineBasisList: Array<{ product?: Product; lineGross: number }> = [];
  let sumGross = 0;

  for (const line of items) {
    if (!line || typeof line.productId !== 'string') continue;
    const qty = Math.max(0, Math.round(Number(line.quantity) || 0));
    if (qty <= 0) continue;
    const prod = products.find((p) => p.id === line.productId);
    if (!prod) continue;
    const lineGross = Math.max(0, prod.priceNpr * qty);
    sumGross += lineGross;
    lineBasisList.push({ product: prod, lineGross });
  }

  const basisDenominator = sumGross > 0 ? sumGross : Math.max(0, subtotalNpr);
  if (lineBasisList.length === 0 || basisDenominator <= 0) {
    return Math.round(safeTotal * (safeTier / 100));
  }

  // If no line item has a matching per-creator override, return exact tier % of totalNpr
  const hasAnyOverride = lineBasisList.some(({ product }) =>
    Boolean(
      findCreatorProductOverride(
        commissionRules,
        creatorPartnerId,
        product?.id
      )
    )
  );
  if (!hasAnyOverride) {
    return Math.round(safeTotal * (safeTier / 100));
  }

  let totalCommission = 0;
  for (const { product, lineGross } of lineBasisList) {
    const share = lineGross / basisDenominator;
    const allocatedTotal = safeTotal * share;
    const resolved = resolveCommissionRate({
      creatorPartnerId,
      creatorTierPct: safeTier,
      product,
      commissionRules,
      fallbackPreference: 'creator_tier',
    });
    totalCommission += allocatedTotal * (resolved.effectivePct / 100);
  }

  return Math.max(0, Math.round(totalCommission));
}
