import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  BATCH_PASSPORTS,
  INITIAL_ADMIN_AFFILIATES,
  INITIAL_CREATOR_PROFILE,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_PROMO_OFFERS,
  INITIAL_REVIEWS,
  INITIAL_STORE_OFFER_SETTINGS,
} from '../data/carenestData.ts';
import {
  AdminAffiliateAccount,
  BatchPassport,
  CreatorPayoutRecord,
  CreatorProductCommissionRule,
  Order,
  OrderLineItem,
  OrderPaymentStatus,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductCategory,
  PromoDiscountType,
  PromoOffer,
  Review,
  ReviewSkinType,
  ShopperProfile,
  StoreOfferSettings,
} from '../types.ts';
import { resolveNepalDeliveryZone } from '../utils/nepalZones.ts';
import {
  calculateOrderAffiliateCommission,
  clampCommissionPct,
  makeCommissionRuleId,
} from '../utils/commission.ts';

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface StoredShopper extends ShopperProfile {
  id: string;
  email: string;
  passwordHash: string;
}

export interface StoredCreatorPartner extends AdminAffiliateAccount {
  passcodeHash: string;
}

export const normalizeLast10 = (phoneStr: string): string =>
  phoneStr.replace(/\D/g, '').slice(-10);

export const formatCurrentDateLabel = (): string =>
  new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });

export const formatTimestampLabel = (): string =>
  new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const isSafeReceiptDataUrl = (val: unknown): string | undefined => {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 950_000) return undefined;
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
};

// ---- Initial Seeded In-Memory Stores (also used to bootstrap empty Supabase tables) ----

const MEMORY_PRODUCTS: Product[] = INITIAL_PRODUCTS.map((p) => ({
  ...p,
  ingredients: [...p.ingredients],
}));

const MEMORY_ORDERS: Order[] = INITIAL_ORDERS.map((o) => ({ ...o }));

const MEMORY_PROMOS: PromoOffer[] = INITIAL_PROMO_OFFERS.map((p) => ({ ...p }));

let MEMORY_OFFER_SETTINGS: StoreOfferSettings = {
  ...INITIAL_STORE_OFFER_SETTINGS,
};

const MEMORY_BATCHES: BatchPassport[] = Object.values(BATCH_PASSPORTS).map((b) => ({
  ...b,
  hplcPeaks: b.hplcPeaks.map((pk) => ({ ...pk })),
}));

const MEMORY_REVIEWS: Review[] = INITIAL_REVIEWS.map((r) => ({
  ...r,
  skinType:
    r.productId === 'skinaid-tinted-sunscreen' || r.productId === 'p1'
      ? 'Melasma & Sun Care'
      : r.productId === 'skinaid-foaming-face-wash' || r.productId === 'p3'
        ? 'Oily & Acne-Prone'
        : r.productId === 'skinaid-repairing-toner' || r.productId === 'p7'
          ? 'Dry & Sensitive'
          : 'All Skin Types',
}));

const MEMORY_PAYOUTS: CreatorPayoutRecord[] = INITIAL_CREATOR_PROFILE.payoutHistory.map(
  (p) => ({
    ...p,
    creatorPartnerId: INITIAL_CREATOR_PROFILE.creatorPartnerId,
    creatorName: INITIAL_CREATOR_PROFILE.fullName,
    walletId: '9841000000',
  })
);

const MEMORY_CREATOR_PRODUCT_COMMISSIONS: CreatorProductCommissionRule[] = [];

const EXTENDED_ORDER_META = new Map<
  string,
  {
    deliveryZoneLabel?: string;
    paymentReceiptUrl?: string;
    cancelledAt?: string;
    items?: OrderLineItem[];
  }
>();

const MEMORY_SHOPPERS: StoredShopper[] = [
  {
    id: 'shp-1',
    fullName: 'Aarohi Tuladhar',
    email: 'aarohi@carenest.np',
    phone: '+977 984-155-7720',
    city: 'Lalitpur',
    address: 'Sanepa Height, Lalitpur Ward 03',
    skinFocus: 'UV & Melasma Protection',
    preferredPayment: 'eSewa',
    emailVerified: true,
    phoneVerified: true,
    memberSince: 'Oct 2026',
    passwordHash: hashSecret('SkinAid@2026'),
  },
];

const VERIFIED_EMAILS = new Set<string>(['aarohi@carenest.np']);

export type OtpChannel = 'email';

interface OtpChallengeRecord {
  key: string;
  channel: OtpChannel;
  target: string;
  codeHash: string;
  expiresAt: number;
  attemptsLeft: number;
  lastSentAt: number;
}

const OTP_CHALLENGES = new Map<string, OtpChallengeRecord>();
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_HMAC_KEY =
  process.env.CARENEST_AUTH_SECRET ||
  process.env.CARENEST_ADMIN_PASSCODE ||
  'CareNestOtp#2026-Secret';

function hashOtpCode(key: string, code: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_KEY)
    .update(`${key}:${code}`)
    .digest('hex');
}

export function normalizeOtpTarget(
  channel: OtpChannel,
  rawTarget: string
): { normalized?: string; display?: string; error?: string } {
  if (channel !== 'email') {
    return {
      error: 'CareNest uses Email OTP verification only.',
    };
  }
  const clean = rawTarget.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { error: 'Enter a valid email address to receive your code.' };
  }
  return { normalized: clean, display: clean };
}

export function createOtpChallenge(
  channel: OtpChannel,
  rawTarget: string
): {
  code?: string;
  normalizedTarget?: string;
  displayTarget?: string;
  expiresInSeconds?: number;
  cooldownSeconds?: number;
  error?: string;
  status?: number;
} {
  const norm = normalizeOtpTarget(channel, rawTarget);
  if (!norm.normalized) {
    return { status: 400, error: norm.error || 'Invalid verification email.' };
  }

  const key = `${channel}:${norm.normalized}`;
  const existing = OTP_CHALLENGES.get(key);
  const now = Date.now();
  if (existing && now - existing.lastSentAt < 10_000) {
    const waitSec = Math.ceil((10_000 - (now - existing.lastSentAt)) / 1000);
    return {
      status: 429,
      error: `Please wait ${waitSec}s before requesting a new verification code.`,
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  OTP_CHALLENGES.set(key, {
    key,
    channel,
    target: norm.normalized,
    codeHash: hashOtpCode(key, code),
    expiresAt: now + OTP_TTL_MS,
    attemptsLeft: OTP_MAX_ATTEMPTS,
    lastSentAt: now,
  });

  return {
    code,
    normalizedTarget: norm.normalized,
    displayTarget: norm.display,
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    cooldownSeconds: 45,
  };
}

export async function verifyOtpChallenge(payload: {
  channel: OtpChannel;
  target: string;
  code: string;
  shopperEmail?: string;
}): Promise<{
  verified?: boolean;
  channel?: OtpChannel;
  normalizedTarget?: string;
  profile?: ShopperProfile;
  error?: string;
  status?: number;
}> {
  const norm = normalizeOtpTarget(payload.channel, payload.target);
  if (!norm.normalized) {
    return { status: 400, error: norm.error || 'Invalid email address.' };
  }

  const cleanCode = (payload.code || '').replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    return {
      status: 400,
      error: 'Enter the 6-digit verification code sent to your email.',
    };
  }

  const key = `${payload.channel}:${norm.normalized}`;
  const record = OTP_CHALLENGES.get(key);
  if (!record) {
    return {
      status: 400,
      error: 'No active verification code found. Please request a new code.',
    };
  }

  if (Date.now() > record.expiresAt) {
    OTP_CHALLENGES.delete(key);
    return {
      status: 410,
      error: 'This 6-digit verification code has expired. Please request a new code.',
    };
  }

  const candidateHash = hashOtpCode(key, cleanCode);
  const candBuf = Buffer.from(candidateHash, 'utf8');
  const expBuf = Buffer.from(record.codeHash, 'utf8');
  const matches =
    candBuf.length === expBuf.length && crypto.timingSafeEqual(candBuf, expBuf);

  if (!matches) {
    record.attemptsLeft -= 1;
    if (record.attemptsLeft <= 0) {
      OTP_CHALLENGES.delete(key);
      return {
        status: 429,
        error:
          'Too many incorrect attempts. Please request a fresh 6-digit verification code.',
      };
    }
    OTP_CHALLENGES.set(key, record);
    return {
      status: 401,
      error: `Invalid 6-digit code. ${record.attemptsLeft} attempt${record.attemptsLeft === 1 ? '' : 's'} remaining.`,
    };
  }

  OTP_CHALLENGES.delete(key);
  VERIFIED_EMAILS.add(norm.normalized);

  let updatedProfile: ShopperProfile | undefined;
  const lookupKey = payload.shopperEmail?.trim() || norm.normalized;
  const existingShopper = await findShopperByIdentifier(lookupKey);
  if (existingShopper) {
    updatedProfile =
      (await updateShopperProfileRecord(existingShopper.email, {
        emailVerified: true,
      })) ?? undefined;
  }

  return {
    verified: true,
    channel: 'email',
    normalizedTarget: norm.normalized,
    profile: updatedProfile,
  };
}

const SEED_CREATOR_PASSCODES: Record<string, string> = {
  'CN-CR-1001': 'Aayu#2026',
  'CN-CR-1002': 'Srija#2026',
  'CN-CR-1003': 'Roshni#2026',
  'CN-CR-1004': 'Kriti#2026',
};

const MEMORY_CREATORS: StoredCreatorPartner[] = INITIAL_ADMIN_AFFILIATES.map(
  (aff) => {
    const { passcode, ...rest } = aff;
    const seedSecret =
      passcode || SEED_CREATOR_PASSCODES[aff.creatorPartnerId] || 'CareNest#2026';
    return {
      ...rest,
      email: aff.email || '',
      phone: aff.phone || '',
      tiktokHandle: aff.tiktokHandle || aff.handle,
      deliveryAddress: aff.deliveryAddress || 'Kathmandu, Nepal',
      createdAt: aff.createdAt || 'Oct 02, 2026',
      createdByAdmin: aff.createdByAdmin || 'CareNest HQ Admin',
      passcodeHash: hashSecret(seedSecret),
    };
  }
);

// ---- Optional Supabase Server Client ----

function initSupabaseClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (
    !url ||
    !key ||
    url.includes('YOUR_PROJECT_ID') ||
    key.includes('YOUR_SUPABASE')
  ) {
    return null;
  }

  try {
    return createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch (err) {
    console.warn('Supabase initialization failed, using in-memory fallback:', err);
    return null;
  }
}

const supabase: SupabaseClient | null = initSupabaseClient();
let supabaseUnavailableWarned = false;
let supabaseOffersUnavailable = false;
let supabaseCommissionRulesUnavailable = false;
let supabaseSeededOnce = false;
let supabaseOffersSeededOnce = false;

function warnSupabaseFallback(context: string, err: unknown) {
  if (!supabaseUnavailableWarned) {
    supabaseUnavailableWarned = true;
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      `[CareNest DB] Supabase fallback triggered during ${context}: ${msg}. Using in-memory store.`
    );
  }
}

export function getPersistenceMode(): 'supabase' | 'memory' {
  return supabase && !supabaseUnavailableWarned ? 'supabase' : 'memory';
}

// ---- Row Mappers (Snake Case <-> Domain Types) ----

type AnyRow = Record<string, unknown>;

function toStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : val != null ? String(val) : fallback;
}

function toNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toBool(val: unknown, fallback = false): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function mapProductRow(row: AnyRow): Product {
  const ingredientsRaw = row.ingredients;
  const ingredients = Array.isArray(ingredientsRaw)
    ? ingredientsRaw.map((x) => String(x))
    : typeof ingredientsRaw === 'string'
      ? (() => {
          try {
            const parsed = JSON.parse(ingredientsRaw);
            return Array.isArray(parsed) ? parsed.map(String) : [];
          } catch {
            return ingredientsRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
          }
        })()
      : [];

  return {
    id: toStr(row.id),
    name: toStr(row.name),
    shortName: toStr(row.short_name ?? row.shortName),
    brandLine: toStr(row.brand_line ?? row.brandLine, 'SkinAid · Skin Care'),
    category: toStr(row.category, 'Skin Care') as Exclude<
      ProductCategory,
      'All Formulations'
    >,
    priceNpr: toNum(row.price_npr ?? row.priceNpr, 0),
    compareAtNpr: toNum(row.compare_at_npr ?? row.compareAtNpr, 0),
    manufacturerCostNpr: toNum(
      row.manufacturer_cost_npr ?? row.manufacturerCostNpr,
      0
    ),
    volume: toStr(row.volume, '50 ml'),
    rating: toNum(row.rating, 5.0),
    reviewCount: toNum(row.review_count ?? row.reviewCount, 0),
    image: toStr(row.image),
    isPackshot: toBool(row.is_packshot ?? row.isPackshot, true),
    batchCode: toStr(row.batch_code ?? row.batchCode, 'SA-26-101'),
    originRegion: toStr(
      row.origin_region ?? row.originRegion,
      'Phytomax Care · Chitwan'
    ),
    keyMetricStat: toStr(row.key_metric_stat ?? row.keyMetricStat),
    keyMetricLabel: toStr(row.key_metric_label ?? row.keyMetricLabel),
    formulationType: toStr(row.formulation_type ?? row.formulationType),
    description: toStr(row.description),
    ingredients,
    affiliateCommissionPct: Math.min(
      99,
      Math.max(
        0,
        toNum(row.affiliate_commission_pct ?? row.affiliateCommissionPct, 5)
      )
    ),
    stockUnits: Math.max(0, toNum(row.stock_units ?? row.stockUnits, 0)),
    featured: toBool(row.featured, false),
  };
}

function toProductRow(product: Product, sortOrder = 0): AnyRow {
  return {
    id: product.id,
    name: product.name,
    short_name: product.shortName,
    brand_line: product.brandLine,
    category: product.category,
    price_npr: Math.max(1, Math.round(product.priceNpr)),
    compare_at_npr: Math.max(
      Math.round(product.priceNpr),
      Math.round(product.compareAtNpr)
    ),
    manufacturer_cost_npr: Math.max(
      0,
      Math.round(product.manufacturerCostNpr ?? 0)
    ),
    volume: product.volume,
    rating: product.rating,
    review_count: product.reviewCount,
    image: product.image,
    is_packshot: Boolean(product.isPackshot ?? true),
    batch_code: product.batchCode,
    origin_region: product.originRegion,
    key_metric_stat: product.keyMetricStat,
    key_metric_label: product.keyMetricLabel,
    formulation_type: product.formulationType,
    description: product.description,
    ingredients: product.ingredients,
    affiliate_commission_pct: Math.min(
      99,
      Math.max(0, Math.round(product.affiliateCommissionPct * 10) / 10)
    ),
    stock_units: Math.max(0, Math.round(product.stockUnits)),
    featured: Boolean(product.featured),
    sort_order: sortOrder,
    updated_at: new Date().toISOString(),
  };
}

function mapOrderRow(row: AnyRow): Order {
  const rawMethod = toStr(row.payment_method ?? row.paymentMethod, 'COD');
  const paymentMethod: PaymentMethod =
    rawMethod === 'eSewa' ||
    rawMethod === 'Khalti' ||
    rawMethod === 'Kumari Bank' ||
    rawMethod === 'COD'
      ? rawMethod
      : 'COD';

  const rawPaymentStatus = toStr(
    row.payment_status ?? row.paymentStatus,
    paymentMethod === 'COD' ? 'cod_pending' : 'pending_verification'
  );
  const paymentStatus: OrderPaymentStatus =
    rawPaymentStatus === 'pending_verification' ||
    rawPaymentStatus === 'verified' ||
    rawPaymentStatus === 'rejected' ||
    rawPaymentStatus === 'cod_pending' ||
    rawPaymentStatus === 'cod_collected'
      ? rawPaymentStatus
      : paymentMethod === 'COD'
        ? 'cod_pending'
        : 'pending_verification';

  const rawStatus = toStr(row.status, 'Packing in Lab');
  const status: OrderStatus =
    rawStatus === 'Packing in Lab' ||
    rawStatus === 'Dispatched' ||
    rawStatus === 'Delivered' ||
    rawStatus === 'Cancelled'
      ? rawStatus
      : 'Packing in Lab';

  const id = toStr(row.id);
  const ext = EXTENDED_ORDER_META.get(id.toUpperCase());

  return {
    id,
    date: toStr(row.date),
    customerName: toStr(row.customer_name ?? row.customerName),
    customerEmail:
      (row.customer_email ?? row.customerEmail)
        ? toStr(row.customer_email ?? row.customerEmail)
        : undefined,
    phone: toStr(row.phone),
    address: toStr(row.address),
    city: toStr(row.city),
    itemsSummary: toStr(row.items_summary ?? row.itemsSummary),
    items: ext?.items,
    subtotalNpr: toNum(row.subtotal_npr ?? row.subtotalNpr, 0),
    discountNpr: toNum(row.discount_npr ?? row.discountNpr, 0),
    totalNpr: toNum(row.total_npr ?? row.totalNpr, 0),
    deliveryFeeNpr:
      row.delivery_fee_npr != null || row.deliveryFeeNpr != null
        ? toNum(row.delivery_fee_npr ?? row.deliveryFeeNpr, 0)
        : undefined,
    deliveryZoneLabel:
      (row.delivery_zone_label ?? row.deliveryZoneLabel)
        ? toStr(row.delivery_zone_label ?? row.deliveryZoneLabel)
        : ext?.deliveryZoneLabel,
    promoCodeUsed:
      (row.promo_code_used ?? row.promoCodeUsed)
        ? toStr(row.promo_code_used ?? row.promoCodeUsed)
        : undefined,
    promoDiscountNpr:
      row.promo_discount_npr != null || row.promoDiscountNpr != null
        ? toNum(row.promo_discount_npr ?? row.promoDiscountNpr, 0)
        : undefined,
    promoLabel:
      (row.promo_label ?? row.promoLabel)
        ? toStr(row.promo_label ?? row.promoLabel)
        : undefined,
    affiliateCodeUsed:
      (row.affiliate_code_used ?? row.affiliateCodeUsed)
        ? toStr(row.affiliate_code_used ?? row.affiliateCodeUsed)
        : undefined,
    affiliateCommissionNpr:
      row.affiliate_commission_npr != null || row.affiliateCommissionNpr != null
        ? toNum(row.affiliate_commission_npr ?? row.affiliateCommissionNpr, 0)
        : undefined,
    commissionSettled: toBool(
      row.commission_settled ?? row.commissionSettled,
      false
    ),
    paymentMethod,
    paymentCollected: toBool(
      row.payment_collected ?? row.paymentCollected,
      false
    ),
    paymentStatus,
    paymentTransactionId:
      (row.payment_transaction_id ?? row.paymentTransactionId)
        ? toStr(row.payment_transaction_id ?? row.paymentTransactionId)
        : undefined,
    paymentRemarks:
      (row.payment_remarks ?? row.paymentRemarks)
        ? toStr(row.payment_remarks ?? row.paymentRemarks)
        : undefined,
    paymentReceiptUrl:
      isSafeReceiptDataUrl(row.payment_receipt_url ?? row.paymentReceiptUrl) ??
      ext?.paymentReceiptUrl,
    paymentReceivingId:
      (row.payment_receiving_id ?? row.paymentReceivingId)
        ? toStr(row.payment_receiving_id ?? row.paymentReceivingId)
        : undefined,
    paymentSubmittedAt:
      (row.payment_submitted_at ?? row.paymentSubmittedAt)
        ? toStr(row.payment_submitted_at ?? row.paymentSubmittedAt)
        : undefined,
    paymentVerifiedAt:
      (row.payment_verified_at ?? row.paymentVerifiedAt)
        ? toStr(row.payment_verified_at ?? row.paymentVerifiedAt)
        : undefined,
    paymentRejectionNote:
      (row.payment_rejection_note ?? row.paymentRejectionNote)
        ? toStr(row.payment_rejection_note ?? row.paymentRejectionNote)
        : undefined,
    paymentGatewayMode:
      row.payment_gateway_mode === 'Live' || row.payment_gateway_mode === 'Sandbox'
        ? row.payment_gateway_mode
        : undefined,
    status,
    cancelledAt:
      (row.cancelled_at ?? row.cancelledAt)
        ? toStr(row.cancelled_at ?? row.cancelledAt)
        : ext?.cancelledAt,
    courierChannel: toStr(
      row.courier_channel ?? row.courierChannel,
      'Kathmandu Valley Express'
    ),
  };
}

function toOrderRow(order: Order, includeExtended = true): AnyRow {
  const base: AnyRow = {
    id: order.id,
    date: order.date,
    customer_name: order.customerName,
    customer_email: order.customerEmail ?? null,
    phone: order.phone,
    address: order.address,
    city: order.city,
    items_summary: order.itemsSummary,
    subtotal_npr: Math.round(order.subtotalNpr),
    discount_npr: Math.round(order.discountNpr),
    total_npr: Math.round(order.totalNpr),
    delivery_fee_npr: Math.round(order.deliveryFeeNpr ?? 0),
    promo_code_used: order.promoCodeUsed ?? null,
    promo_discount_npr: Math.round(order.promoDiscountNpr ?? 0),
    promo_label: order.promoLabel ?? null,
    affiliate_code_used: order.affiliateCodeUsed ?? null,
    affiliate_commission_npr: order.affiliateCommissionNpr ?? 0,
    commission_settled: Boolean(order.commissionSettled),
    payment_method: order.paymentMethod,
    payment_collected: Boolean(order.paymentCollected),
    payment_status: order.paymentStatus,
    payment_transaction_id: order.paymentTransactionId ?? null,
    payment_remarks: order.paymentRemarks ?? null,
    payment_receiving_id: order.paymentReceivingId ?? null,
    payment_submitted_at: order.paymentSubmittedAt ?? null,
    payment_verified_at: order.paymentVerifiedAt ?? null,
    payment_rejection_note: order.paymentRejectionNote ?? null,
    payment_gateway_mode: order.paymentGatewayMode ?? null,
    status: order.status,
    courier_channel: order.courierChannel,
  };
  if (includeExtended) {
    base.delivery_zone_label = order.deliveryZoneLabel ?? null;
    base.payment_receipt_url = order.paymentReceiptUrl ?? null;
    base.cancelled_at = order.cancelledAt ?? null;
  }
  return base;
}

async function upsertOrderToSupabase(order: Order, context: string): Promise<void> {
  EXTENDED_ORDER_META.set(order.id.toUpperCase(), {
    deliveryZoneLabel: order.deliveryZoneLabel,
    paymentReceiptUrl: order.paymentReceiptUrl,
    cancelledAt: order.cancelledAt,
    items: order.items,
  });
  if (!supabase || supabaseUnavailableWarned) return;
  try {
    const { error } = await supabase.from('orders').upsert(toOrderRow(order, true));
    if (error) {
      const msg = (error.message || '').toLowerCase();
      if (msg.includes('column') || msg.includes('schema') || error.code === 'PGRST204') {
        const legacyRes = await supabase.from('orders').upsert(toOrderRow(order, false));
        if (legacyRes.error) throw legacyRes.error;
        return;
      }
      throw error;
    }
  } catch (err) {
    warnSupabaseFallback(context, err);
  }
}

function mapCreatorRow(row: AnyRow): StoredCreatorPartner {
  const statusRaw = toStr(row.status, 'Active');
  const status: StoredCreatorPartner['status'] =
    statusRaw === 'Active' ||
    statusRaw === 'Pending Review' ||
    statusRaw === 'Suspended'
      ? statusRaw
      : 'Active';

  return {
    id: toStr(row.id),
    creatorPartnerId: toStr(row.creator_partner_id ?? row.creatorPartnerId),
    name: toStr(row.name),
    email: toStr(row.email),
    phone: toStr(row.phone),
    handle: toStr(row.handle),
    tiktokHandle: toStr(row.tiktok_handle ?? row.tiktokHandle),
    deliveryAddress: toStr(
      row.delivery_address ?? row.deliveryAddress,
      'Kathmandu, Nepal'
    ),
    referralCode: toStr(row.referral_code ?? row.referralCode),
    passcodeHash: toStr(row.passcode_hash ?? row.passcodeHash),
    tierPct: Math.min(99, Math.max(1, toNum(row.tier_pct ?? row.tierPct, 5))),
    clicks: toNum(row.clicks, 0),
    orders: toNum(row.orders, 0),
    grossSalesNpr: toNum(row.gross_sales_npr ?? row.grossSalesNpr, 0),
    payableCommissionNpr: toNum(
      row.payable_commission_npr ?? row.payableCommissionNpr,
      0
    ),
    payoutChannel:
      (row.payout_channel ?? row.payoutChannel) === 'Khalti'
        ? 'Khalti'
        : 'eSewa',
    status,
    createdAt: toStr(row.created_at ?? row.createdAt, 'Nov 18, 2026'),
    createdByAdmin: toStr(
      row.created_by_admin ?? row.createdByAdmin,
      'CareNest HQ Admin'
    ),
  };
}

function toCreatorRow(creator: StoredCreatorPartner): AnyRow {
  return {
    id: creator.id,
    creator_partner_id: creator.creatorPartnerId,
    name: creator.name,
    email: creator.email ?? '',
    phone: creator.phone ?? '',
    handle: creator.handle,
    tiktok_handle: creator.tiktokHandle ?? '',
    delivery_address: creator.deliveryAddress ?? 'Kathmandu, Nepal',
    referral_code: creator.referralCode,
    passcode_hash: creator.passcodeHash,
    tier_pct: Math.min(99, Math.max(1, creator.tierPct)),
    clicks: creator.clicks,
    orders: creator.orders,
    gross_sales_npr: creator.grossSalesNpr,
    payable_commission_npr: creator.payableCommissionNpr,
    payout_channel: creator.payoutChannel,
    status: creator.status,
    created_at: creator.createdAt || 'Nov 18, 2026',
    created_by_admin: creator.createdByAdmin || 'CareNest HQ Admin',
  };
}

function mapShopperRow(row: AnyRow): StoredShopper {
  const pref = toStr(
    row.preferred_payment ?? row.preferredPayment,
    'eSewa'
  );
  const preferredPayment: PaymentMethod =
    pref === 'eSewa' ||
    pref === 'Khalti' ||
    pref === 'Kumari Bank' ||
    pref === 'COD'
      ? pref
      : 'eSewa';

  const mappedEmail = toStr(row.email).toLowerCase();
  const mappedPhone = toStr(row.phone);
  return {
    id: toStr(row.id),
    fullName: toStr(row.full_name ?? row.fullName),
    email: mappedEmail,
    phone: mappedPhone,
    city: toStr(row.city, 'Lalitpur'),
    address: toStr(row.address),
    skinFocus: toStr(row.skin_focus ?? row.skinFocus, 'UV & Melasma Protection'),
    preferredPayment,
    emailVerified:
      typeof (row.email_verified ?? row.emailVerified) === 'boolean'
        ? Boolean(row.email_verified ?? row.emailVerified)
        : VERIFIED_EMAILS.has(mappedEmail),
    memberSince: toStr(row.member_since ?? row.memberSince, 'Nov 2026'),
    passwordHash: toStr(row.password_hash ?? row.passwordHash),
  };
}

function toShopperRow(shopper: StoredShopper): AnyRow {
  return {
    id: shopper.id,
    full_name: shopper.fullName,
    email: shopper.email.toLowerCase(),
    phone: shopper.phone,
    city: shopper.city,
    address: shopper.address,
    skin_focus: shopper.skinFocus,
    preferred_payment: shopper.preferredPayment,
    member_since: shopper.memberSince,
    password_hash: shopper.passwordHash,
  };
}

export function sanitizeCreator(
  c: StoredCreatorPartner
): AdminAffiliateAccount {
  const { passcodeHash: _omitted, ...safe } = c;
  return safe;
}

export function sanitizeShopper(s: StoredShopper): ShopperProfile {
  return {
    fullName: s.fullName,
    email: s.email,
    phone: s.phone,
    city: s.city,
    address: s.address,
    skinFocus: s.skinFocus,
    preferredPayment: s.preferredPayment,
    emailVerified: Boolean(
      s.emailVerified || VERIFIED_EMAILS.has(s.email.toLowerCase())
    ),
    memberSince: s.memberSince,
  };
}

// ---- Auto-Seed Empty Supabase Tables Once ----

export async function ensureSupabaseSeeded(): Promise<void> {
  if (!supabase || supabaseSeededOnce || supabaseUnavailableWarned) return;
  supabaseSeededOnce = true;

  try {
    const [prodRes, ordRes, crRes, shpRes] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase.from('orders').select('id', { count: 'exact', head: true }),
      supabase.from('creators').select('id', { count: 'exact', head: true }),
      supabase.from('shoppers').select('id', { count: 'exact', head: true }),
    ]);

    if (prodRes.error || ordRes.error || crRes.error || shpRes.error) {
      const firstErr =
        prodRes.error || ordRes.error || crRes.error || shpRes.error;
      warnSupabaseFallback('schema check', firstErr);
      return;
    }

    if ((prodRes.count ?? 0) === 0) {
      await supabase
        .from('products')
        .upsert(MEMORY_PRODUCTS.map((p, idx) => toProductRow(p, idx)));
    }
    if ((ordRes.count ?? 0) === 0) {
      await supabase
        .from('orders')
        .upsert(MEMORY_ORDERS.map((o) => toOrderRow(o)));
    }
    if ((crRes.count ?? 0) === 0) {
      await supabase
        .from('creators')
        .upsert(MEMORY_CREATORS.map((c) => toCreatorRow(c)));
    }
    if ((shpRes.count ?? 0) === 0) {
      await supabase
        .from('shoppers')
        .upsert(MEMORY_SHOPPERS.map((s) => toShopperRow(s)));
    }
  } catch (err) {
    warnSupabaseFallback('initial seed', err);
  }
}

// ---- Products Repository ----

export async function listProducts(): Promise<Product[]> {
  await ensureSupabaseSeeded();
  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      if (Array.isArray(data)) {
        const mapped = data.map((r) => mapProductRow(r as AnyRow));
        MEMORY_PRODUCTS.splice(0, MEMORY_PRODUCTS.length, ...mapped);
        return mapped;
      }
    } catch (err) {
      warnSupabaseFallback('listProducts', err);
    }
  }
  return MEMORY_PRODUCTS;
}

export async function saveProductsCatalog(
  incomingProducts: Product[]
): Promise<Product[]> {
  const sanitized: Product[] = incomingProducts.map((p) => {
    const safePrice = Math.max(1, Math.round(Number(p.priceNpr) || 1));
    const safeCompare = Math.max(
      safePrice,
      Math.round(Number(p.compareAtNpr) || safePrice)
    );
    const safeMfg = Math.max(0, Math.round(Number(p.manufacturerCostNpr) || 0));
    const safeComm = Math.min(
      99,
      Math.max(0, Math.round((Number(p.affiliateCommissionPct) || 0) * 10) / 10)
    );
    const safeStock = Math.max(0, Math.round(Number(p.stockUnits) || 0));
    return {
      ...p,
      priceNpr: safePrice,
      compareAtNpr: safeCompare,
      manufacturerCostNpr: safeMfg,
      affiliateCommissionPct: safeComm,
      stockUnits: safeStock,
    };
  });

  // Always update in-memory mirror
  MEMORY_PRODUCTS.splice(0, MEMORY_PRODUCTS.length, ...sanitized);

  await ensureSupabaseSeeded();
  if (supabase && !supabaseUnavailableWarned && sanitized.length > 0) {
    try {
      const rows = sanitized.map((p, idx) => toProductRow(p, idx));
      const { error } = await supabase.from('products').upsert(rows);
      if (error) throw error;
    } catch (err) {
      warnSupabaseFallback('saveProductsCatalog', err);
    }
  }

  return sanitized;
}

export async function upsertSingleProduct(product: Product): Promise<Product[]> {
  const current = await listProducts();
  const idx = current.findIndex((p) => p.id === product.id);
  const next =
    idx >= 0
      ? current.map((p) => (p.id === product.id ? product : p))
      : [product, ...current];
  return saveProductsCatalog(next);
}

export async function deleteProductRecord(productId: string): Promise<{
  deleted?: boolean;
  deletedProduct?: Product;
  products: Product[];
  error?: string;
  status?: number;
}> {
  const cleanId = (productId || '').trim();
  if (!cleanId) {
    return {
      status: 400,
      error: 'Product ID is required to delete an inventory SKU.',
      products: await listProducts(),
    };
  }

  const current = await listProducts();
  const target = current.find(
    (p) => p.id === cleanId || p.id.toLowerCase() === cleanId.toLowerCase()
  );

  if (!target) {
    return {
      status: 404,
      error: `Product SKU "${cleanId}" was not found in the catalog.`,
      products: current,
    };
  }

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', target.id);
      if (error) throw error;
    } catch (err) {
      return {
        status: 500,
        error:
          err instanceof Error
            ? `Failed to delete SKU from database: ${err.message}`
            : 'Failed to delete SKU from database.',
        products: current,
      };
    }
  }

  const next = current.filter((p) => p.id !== target.id);
  MEMORY_PRODUCTS.splice(0, MEMORY_PRODUCTS.length, ...next);

  return {
    deleted: true,
    deletedProduct: target,
    products: next,
  };
}

// ---- Creators Repository ----

export async function listCreators(): Promise<AdminAffiliateAccount[]> {
  await ensureSupabaseSeeded();
  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase
        .from('creators')
        .select('*')
        .order('inserted_at', { ascending: false });
      if (error) throw error;
      if (Array.isArray(data) && data.length > 0) {
        return data.map((r) => sanitizeCreator(mapCreatorRow(r as AnyRow)));
      }
    } catch (err) {
      warnSupabaseFallback('listCreators', err);
    }
  }
  return MEMORY_CREATORS.map(sanitizeCreator);
}

export async function findCreatorByLogin(
  identifier: string
): Promise<StoredCreatorPartner | null> {
  await ensureSupabaseSeeded();
  const cleanUpper = identifier.trim().toUpperCase();
  const cleanLower = identifier.trim().toLowerCase();

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase.from('creators').select('*');
      if (error) throw error;
      if (Array.isArray(data)) {
        const mapped = data.map((r) => mapCreatorRow(r as AnyRow));
        const match = mapped.find(
          (c) =>
            c.creatorPartnerId.toUpperCase() === cleanUpper ||
            (c.email && c.email.toLowerCase() === cleanLower)
        );
        return match ?? null;
      }
    } catch (err) {
      warnSupabaseFallback('findCreatorByLogin', err);
    }
  }

  return (
    MEMORY_CREATORS.find(
      (c) =>
        c.creatorPartnerId.toUpperCase() === cleanUpper ||
        (c.email && c.email.toLowerCase() === cleanLower)
    ) ?? null
  );
}

export async function findCreatorByCode(
  referralCode: string
): Promise<StoredCreatorPartner | null> {
  await ensureSupabaseSeeded();
  const cleanCode = referralCode.trim().toUpperCase();
  if (!cleanCode) return null;

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase
        .from('creators')
        .select('*')
        .eq('referral_code', cleanCode)
        .maybeSingle();
      if (error) throw error;
      if (data) return mapCreatorRow(data as AnyRow);
    } catch (err) {
      warnSupabaseFallback('findCreatorByCode', err);
    }
  }

  return (
    MEMORY_CREATORS.find((c) => c.referralCode.toUpperCase() === cleanCode) ??
    null
  );
}

export async function createCreatorPartner(payload: {
  creatorPartnerId: string;
  name: string;
  email?: string;
  phone?: string;
  handle?: string;
  tiktokHandle?: string;
  deliveryAddress?: string;
  referralCode: string;
  passcode: string;
  tierPct?: number;
  payoutChannel?: 'eSewa' | 'Khalti';
}): Promise<{ creator?: AdminAffiliateAccount; error?: string; status?: number }> {
  await ensureSupabaseSeeded();

  const cleanPartnerId = payload.creatorPartnerId.trim().toUpperCase();
  const cleanCode = payload.referralCode.trim().toUpperCase();
  const cleanPass = payload.passcode.trim();
  const cleanName = payload.name.trim();

  if (!cleanPartnerId || !cleanName || !cleanCode || cleanPass.length < 6) {
    return {
      status: 400,
      error:
        'Partner ID, creator name, referral code, and 6+ character passcode are required.',
    };
  }

  const existing = await listCreators();
  if (
    existing.some(
      (c) => c.creatorPartnerId.toUpperCase() === cleanPartnerId
    )
  ) {
    return {
      status: 409,
      error: `Creator Partner ID ${cleanPartnerId} is already assigned.`,
    };
  }

  const cappedTier = Math.min(99, Math.max(1, Number(payload.tierPct) || 5));
  const newPartner: StoredCreatorPartner = {
    id: `aff-${Date.now()}`,
    creatorPartnerId: cleanPartnerId,
    name: cleanName,
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    phone: typeof payload.phone === 'string' ? payload.phone.trim() : '',
    handle:
      typeof payload.handle === 'string' && payload.handle.trim()
        ? payload.handle.trim()
        : `@${cleanCode.toLowerCase()}`,
    tiktokHandle:
      typeof payload.tiktokHandle === 'string'
        ? payload.tiktokHandle.trim()
        : '',
    deliveryAddress:
      typeof payload.deliveryAddress === 'string' && payload.deliveryAddress.trim()
        ? payload.deliveryAddress.trim()
        : 'Kathmandu, Nepal',
    referralCode: cleanCode,
    passcodeHash: hashSecret(cleanPass),
    tierPct: cappedTier,
    clicks: 0,
    orders: 0,
    grossSalesNpr: 0,
    payableCommissionNpr: 0,
    payoutChannel: payload.payoutChannel === 'Khalti' ? 'Khalti' : 'eSewa',
    status: 'Active',
    createdAt: formatCurrentDateLabel(),
    createdByAdmin: 'CareNest HQ Admin',
  };

  MEMORY_CREATORS.unshift(newPartner);

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { error } = await supabase
        .from('creators')
        .insert(toCreatorRow(newPartner));
      if (error) throw error;
    } catch (err) {
      warnSupabaseFallback('createCreatorPartner', err);
    }
  }

  return { creator: sanitizeCreator(newPartner) };
}

export async function updateCreatorPartner(
  partnerIdOrId: string,
  updates: {
    status?: 'Active' | 'Pending Review' | 'Suspended';
    tierPct?: number;
    passcode?: string;
    settlePayout?: boolean;
    name?: string;
    handle?: string;
    tiktokHandle?: string;
    deliveryAddress?: string;
    payableCommissionNpr?: number;
    orders?: number;
    grossSalesNpr?: number;
    clicks?: number;
  }
): Promise<{ creator?: AdminAffiliateAccount; error?: string; status?: number }> {
  await ensureSupabaseSeeded();
  const cleanTarget = partnerIdOrId.trim().toUpperCase();

  let target: StoredCreatorPartner | null = null;

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase.from('creators').select('*');
      if (error) throw error;
      if (Array.isArray(data)) {
        const mapped = data.map((r) => mapCreatorRow(r as AnyRow));
        target =
          mapped.find(
            (c) =>
              c.creatorPartnerId.toUpperCase() === cleanTarget ||
              c.id.toUpperCase() === cleanTarget
          ) ?? null;
      }
    } catch (err) {
      warnSupabaseFallback('updateCreatorPartner:lookup', err);
    }
  }

  if (!target) {
    target =
      MEMORY_CREATORS.find(
        (c) =>
          c.creatorPartnerId.toUpperCase() === cleanTarget ||
          c.id.toUpperCase() === cleanTarget
      ) ?? null;
  }

  if (!target) {
    return { status: 404, error: 'Creator Partner ID not found.' };
  }

  const next: StoredCreatorPartner = { ...target };

  if (
    updates.status === 'Active' ||
    updates.status === 'Pending Review' ||
    updates.status === 'Suspended'
  ) {
    next.status = updates.status;
  }
  if (typeof updates.tierPct === 'number' && Number.isFinite(updates.tierPct)) {
    next.tierPct = Math.min(99, Math.max(1, Math.round(updates.tierPct * 10) / 10));
  }
  if (typeof updates.passcode === 'string' && updates.passcode.trim().length >= 6) {
    next.passcodeHash = hashSecret(updates.passcode.trim());
  }
  if (updates.settlePayout) {
    if (target.payableCommissionNpr > 0) {
      MEMORY_PAYOUTS.unshift({
        id: `pay-${Date.now().toString().slice(-6)}`,
        creatorPartnerId: target.creatorPartnerId,
        creatorName: target.name,
        date: formatCurrentDateLabel(),
        channel: 'eSewa',
        walletId: target.phone || 'Verified Partner Wallet',
        amountNpr: target.payableCommissionNpr,
        reference: `ADM-SET-${Math.floor(1000 + Math.random() * 9000)}`,
        status: 'Paid',
        paidAt: formatTimestampLabel(),
        adminNote: 'Direct settlement marked Paid by CareNest Admin',
      });
    }
    next.payableCommissionNpr = 0;
  }
  if (typeof updates.payableCommissionNpr === 'number') {
    next.payableCommissionNpr = Math.max(0, Math.round(updates.payableCommissionNpr));
  }
  if (typeof updates.orders === 'number') {
    next.orders = Math.max(0, Math.round(updates.orders));
  }
  if (typeof updates.grossSalesNpr === 'number') {
    next.grossSalesNpr = Math.max(0, Math.round(updates.grossSalesNpr));
  }
  if (typeof updates.clicks === 'number') {
    next.clicks = Math.max(0, Math.round(updates.clicks));
  }
  if (typeof updates.name === 'string' && updates.name.trim()) {
    next.name = updates.name.trim();
  }
  if (typeof updates.handle === 'string' && updates.handle.trim()) {
    next.handle = updates.handle.trim();
  }
  if (typeof updates.tiktokHandle === 'string' && updates.tiktokHandle.trim()) {
    next.tiktokHandle = updates.tiktokHandle.trim();
  }
  if (typeof updates.deliveryAddress === 'string' && updates.deliveryAddress.trim()) {
    next.deliveryAddress = updates.deliveryAddress.trim();
  }

  const memIdx = MEMORY_CREATORS.findIndex((c) => c.id === next.id);
  if (memIdx >= 0) {
    MEMORY_CREATORS[memIdx] = next;
  } else {
    MEMORY_CREATORS.unshift(next);
  }

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { error } = await supabase
        .from('creators')
        .upsert(toCreatorRow(next));
      if (error) throw error;
    } catch (err) {
      warnSupabaseFallback('updateCreatorPartner:upsert', err);
    }
  }

  return { creator: sanitizeCreator(next) };
}

// ---- Per-Creator, Per-Product Commission Overrides ----

function mapCommissionRuleRow(row: AnyRow): CreatorProductCommissionRule {
  const creatorPartnerId = toStr(
    row.creator_partner_id ?? row.creatorPartnerId
  )
    .trim()
    .toUpperCase();
  const productId = toStr(row.product_id ?? row.productId).trim();
  const rawPct = toNum(row.commission_pct ?? row.commissionPct, 0);
  return {
    id: toStr(row.id) || makeCommissionRuleId(creatorPartnerId, productId),
    creatorPartnerId,
    productId,
    commissionPct: clampCommissionPct(rawPct),
    updatedAt: toStr(row.updated_at ?? row.updatedAt) || undefined,
  };
}

function toCommissionRuleRow(rule: CreatorProductCommissionRule): AnyRow {
  return {
    id: rule.id,
    creator_partner_id: rule.creatorPartnerId,
    product_id: rule.productId,
    commission_pct: clampCommissionPct(rule.commissionPct),
    updated_at: rule.updatedAt || new Date().toISOString(),
  };
}

export async function listCreatorProductCommissions(
  creatorPartnerId?: string
): Promise<CreatorProductCommissionRule[]> {
  const filterCreator = creatorPartnerId?.trim().toUpperCase();
  if (
    supabase &&
    !supabaseUnavailableWarned &&
    !supabaseCommissionRulesUnavailable
  ) {
    try {
      const { data, error } = await supabase
        .from('creator_product_commissions')
        .select('*')
        .order('updated_at', { ascending: false });
      if (error) throw error;
      if (Array.isArray(data)) {
        const mapped = data.map((r) => mapCommissionRuleRow(r as AnyRow));
        MEMORY_CREATOR_PRODUCT_COMMISSIONS.splice(
          0,
          MEMORY_CREATOR_PRODUCT_COMMISSIONS.length,
          ...mapped
        );
        return filterCreator
          ? mapped.filter(
              (r) => r.creatorPartnerId.toUpperCase() === filterCreator
            )
          : mapped;
      }
    } catch {
      supabaseCommissionRulesUnavailable = true;
    }
  }

  return filterCreator
    ? MEMORY_CREATOR_PRODUCT_COMMISSIONS.filter(
        (r) => r.creatorPartnerId.toUpperCase() === filterCreator
      )
    : MEMORY_CREATOR_PRODUCT_COMMISSIONS;
}

export async function upsertCreatorProductCommission(payload: {
  creatorPartnerId: string;
  productId: string;
  commissionPct: number;
}): Promise<{
  rule?: CreatorProductCommissionRule;
  rules: CreatorProductCommissionRule[];
  error?: string;
  status?: number;
}> {
  const cleanCreatorId = (payload.creatorPartnerId || '').trim().toUpperCase();
  const cleanProductId = (payload.productId || '').trim();
  const rawPct = Number(payload.commissionPct);

  if (!cleanCreatorId || !cleanProductId) {
    return {
      status: 400,
      error: 'Both creatorPartnerId and productId are required.',
      rules: await listCreatorProductCommissions(),
    };
  }
  if (!Number.isFinite(rawPct) || rawPct < 0 || rawPct > 99) {
    return {
      status: 400,
      error: 'Commission percentage must be a number between 0% and 99%.',
      rules: await listCreatorProductCommissions(),
    };
  }

  const [creators, catalog] = await Promise.all([
    listCreators(),
    listProducts(),
  ]);

  const matchedCreator = creators.find(
    (c) =>
      c.creatorPartnerId.toUpperCase() === cleanCreatorId ||
      c.id.toUpperCase() === cleanCreatorId
  );
  if (!matchedCreator) {
    return {
      status: 404,
      error: `Creator Partner ID "${cleanCreatorId}" was not found.`,
      rules: await listCreatorProductCommissions(),
    };
  }
  const canonicalCreatorId = matchedCreator.creatorPartnerId.toUpperCase();

  const productExists = catalog.some((p) => p.id === cleanProductId);
  if (!productExists) {
    return {
      status: 404,
      error: `Product SKU "${cleanProductId}" was not found.`,
      rules: await listCreatorProductCommissions(),
    };
  }

  const current = await listCreatorProductCommissions();
  const rule: CreatorProductCommissionRule = {
    id: makeCommissionRuleId(canonicalCreatorId, cleanProductId),
    creatorPartnerId: canonicalCreatorId,
    productId: cleanProductId,
    commissionPct: clampCommissionPct(rawPct),
    updatedAt: new Date().toISOString(),
  };

  const existingIdx = current.findIndex(
    (r) =>
      r.creatorPartnerId.toUpperCase() === canonicalCreatorId &&
      r.productId === cleanProductId
  );
  const next =
    existingIdx >= 0
      ? current.map((r, i) => (i === existingIdx ? rule : r))
      : [rule, ...current];

  MEMORY_CREATOR_PRODUCT_COMMISSIONS.splice(
    0,
    MEMORY_CREATOR_PRODUCT_COMMISSIONS.length,
    ...next
  );

  if (
    supabase &&
    !supabaseUnavailableWarned &&
    !supabaseCommissionRulesUnavailable
  ) {
    try {
      const { error } = await supabase
        .from('creator_product_commissions')
        .upsert(toCommissionRuleRow(rule));
      if (error) throw error;
    } catch {
      supabaseCommissionRulesUnavailable = true;
    }
  }

  return { rule, rules: next };
}

export async function deleteCreatorProductCommission(
  creatorPartnerId: string,
  productId: string
): Promise<{
  deleted: boolean;
  rules: CreatorProductCommissionRule[];
  error?: string;
  status?: number;
}> {
  const cleanCreatorId = (creatorPartnerId || '').trim().toUpperCase();
  const cleanProductId = (productId || '').trim();
  if (!cleanCreatorId || !cleanProductId) {
    return {
      deleted: false,
      status: 400,
      error: 'Both creatorPartnerId and productId are required.',
      rules: await listCreatorProductCommissions(),
    };
  }

  const [creators, current] = await Promise.all([
    listCreators(),
    listCreatorProductCommissions(),
  ]);
  const matchedCreator = creators.find(
    (c) =>
      c.creatorPartnerId.toUpperCase() === cleanCreatorId ||
      c.id.toUpperCase() === cleanCreatorId
  );
  const canonicalCreatorId = matchedCreator
    ? matchedCreator.creatorPartnerId.toUpperCase()
    : cleanCreatorId;

  const target = current.find(
    (r) =>
      r.creatorPartnerId.toUpperCase() === canonicalCreatorId &&
      r.productId === cleanProductId
  );
  const next = current.filter(
    (r) =>
      !(
        r.creatorPartnerId.toUpperCase() === canonicalCreatorId &&
        r.productId === cleanProductId
      )
  );

  MEMORY_CREATOR_PRODUCT_COMMISSIONS.splice(
    0,
    MEMORY_CREATOR_PRODUCT_COMMISSIONS.length,
    ...next
  );

  if (
    supabase &&
    !supabaseUnavailableWarned &&
    !supabaseCommissionRulesUnavailable
  ) {
    try {
      await supabase
        .from('creator_product_commissions')
        .delete()
        .eq(
          'id',
          target?.id || makeCommissionRuleId(canonicalCreatorId, cleanProductId)
        );
    } catch {
      supabaseCommissionRulesUnavailable = true;
    }
  }

  return { deleted: Boolean(target), rules: next };
}

// ---- Orders Repository ----

export async function listOrders(): Promise<Order[]> {
  await ensureSupabaseSeeded();
  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (Array.isArray(data) && data.length > 0) {
        return data.map((r) => mapOrderRow(r as AnyRow));
      }
    } catch (err) {
      warnSupabaseFallback('listOrders', err);
    }
  }
  return MEMORY_ORDERS;
}

export async function findOrderById(orderId: string): Promise<Order | null> {
  const cleanId = orderId.trim().replace(/^#/, '').toUpperCase();
  if (!cleanId) return null;
  await ensureSupabaseSeeded();

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .ilike('id', cleanId)
        .maybeSingle();
      if (error) throw error;
      if (data) return mapOrderRow(data as AnyRow);
    } catch (err) {
      warnSupabaseFallback('findOrderById', err);
    }
  }

  return (
    MEMORY_ORDERS.find((o) => o.id.toUpperCase() === cleanId) ?? null
  );
}

export async function createOrderRecord(payload: {
  id?: string;
  date?: string;
  customerName: string;
  customerEmail?: string;
  phone: string;
  address: string;
  city: string;
  itemsSummary: string;
  items?: OrderLineItem[];
  subtotalNpr: number;
  discountNpr?: number;
  totalNpr: number;
  deliveryFeeNpr?: number;
  deliveryZoneLabel?: string;
  promoCodeUsed?: string;
  promoDiscountNpr?: number;
  promoLabel?: string;
  affiliateCodeUsed?: string;
  affiliateCommissionNpr?: number;
  paymentMethod: PaymentMethod;
  paymentTransactionId?: string;
  paymentRemarks?: string;
  paymentReceiptUrl?: string;
  paymentReceivingId?: string;
  paymentSubmittedAt?: string;
  paymentGatewayMode?: 'Live' | 'Sandbox';
  courierChannel?: string;
}): Promise<{
  order?: Order;
  updatedProducts?: Product[];
  error?: string;
  status?: number;
}> {
  await ensureSupabaseSeeded();

  // Validate stock availability and prepare stock decrement when structured line items are supplied
  let updatedProducts: Product[] | undefined;
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    const qtyByProductId = new Map<string, number>();
    for (const line of payload.items) {
      if (!line || typeof line.productId !== 'string') continue;
      const qty = Math.max(0, Math.round(Number(line.quantity) || 0));
      if (qty > 0) {
        qtyByProductId.set(
          line.productId,
          (qtyByProductId.get(line.productId) || 0) + qty
        );
      }
    }

    if (qtyByProductId.size > 0) {
      const currentProducts = await listProducts();
      for (const [productId, requestedQty] of qtyByProductId.entries()) {
        const prod = currentProducts.find((p) => p.id === productId);
        if (!prod) continue;
        if (prod.stockUnits <= 0) {
          return {
            status: 409,
            error: `"${prod.shortName}" is currently out of stock. Please remove it from your bag before placing the order.`,
          };
        }
        if (requestedQty > prod.stockUnits) {
          return {
            status: 409,
            error: `Only ${prod.stockUnits} unit${prod.stockUnits === 1 ? '' : 's'} of "${prod.shortName}" remaining in stock (requested ${requestedQty}).`,
          };
        }
      }

      const decrementedCatalog = currentProducts.map((p) => {
        const orderedQty = qtyByProductId.get(p.id) || 0;
        if (orderedQty <= 0) return p;
        return {
          ...p,
          stockUnits: Math.max(0, p.stockUnits - orderedQty),
        };
      });
      updatedProducts = await saveProductsCatalog(decrementedCatalog);
    }
  }

  const existingOrders = await listOrders();

  const numericIds = existingOrders
    .map((o) => Number(o.id.replace(/\D/g, '')))
    .filter((n) => Number.isFinite(n));
  const nextSequentialNum = Math.max(415, ...numericIds) + 1;

  let chosenId =
    payload.id && payload.id.trim()
      ? payload.id.trim().toUpperCase()
      : `CN-${nextSequentialNum}`;

  if (existingOrders.some((o) => o.id.toUpperCase() === chosenId)) {
    chosenId = `CN-${nextSequentialNum}`;
  }

  const validMethod: PaymentMethod =
    payload.paymentMethod === 'eSewa' ||
    payload.paymentMethod === 'Khalti' ||
    payload.paymentMethod === 'Kumari Bank' ||
    payload.paymentMethod === 'COD'
      ? payload.paymentMethod
      : 'COD';

  const initialPaymentStatus: OrderPaymentStatus =
    validMethod === 'COD' ? 'cod_pending' : 'pending_verification';

  const cleanCode = payload.affiliateCodeUsed
    ? payload.affiliateCodeUsed.trim().toUpperCase()
    : undefined;

  const cleanPromoCode = payload.promoCodeUsed
    ? payload.promoCodeUsed.trim().toUpperCase()
    : undefined;

  let resolvedCommission = Math.max(
    0,
    Math.round(Number(payload.affiliateCommissionNpr) || 0)
  );

  if (cleanCode) {
    const creator = await findCreatorByCode(cleanCode);
    if (creator) {
      if (Array.isArray(payload.items) && payload.items.length > 0) {
        const [catalog, commissionRules] = await Promise.all([
          listProducts(),
          listCreatorProductCommissions(creator.creatorPartnerId),
        ]);
        resolvedCommission = calculateOrderAffiliateCommission({
          items: payload.items,
          products: catalog,
          subtotalNpr: payload.subtotalNpr,
          totalNpr: payload.totalNpr,
          creatorPartnerId: creator.creatorPartnerId,
          creatorTierPct: creator.tierPct,
          commissionRules,
        });
      } else if (resolvedCommission <= 0) {
        const cappedTier = Math.min(99, Math.max(0, creator.tierPct));
        resolvedCommission = Math.round(
          Math.max(0, payload.totalNpr) * (cappedTier / 100)
        );
      }
      await updateCreatorPartner(creator.creatorPartnerId, {
        orders: creator.orders + 1,
        grossSalesNpr: creator.grossSalesNpr + Math.round(payload.totalNpr),
      });
    }
  }

  const promoDiscountValue = Math.max(
    0,
    Math.round(Number(payload.promoDiscountNpr ?? payload.discountNpr ?? 0))
  );
  if (cleanPromoCode) {
    await recordPromoRedemption(cleanPromoCode, promoDiscountValue);
  }

  const offerSettings = await getOfferSettings();
  const zoneInfo = resolveNepalDeliveryZone(payload.city, offerSettings);
  const safeReceiptUrl = isSafeReceiptDataUrl(payload.paymentReceiptUrl);
  const autoZoneDeliveryFee =
    offerSettings.freeDeliveryThresholdNpr > 0 &&
    payload.subtotalNpr >= offerSettings.freeDeliveryThresholdNpr
      ? 0
      : zoneInfo.feeNpr;

  const newOrder: Order = {
    id: chosenId,
    date: payload.date || formatCurrentDateLabel(),
    customerName: payload.customerName.trim() || 'CareNest Customer',
    customerEmail: payload.customerEmail?.trim() || undefined,
    phone: payload.phone.trim(),
    address: payload.address.trim(),
    city: payload.city.trim() || 'Lalitpur',
    itemsSummary: payload.itemsSummary.trim() || 'Skin AID Order',
    items: Array.isArray(payload.items) ? payload.items : undefined,
    subtotalNpr: Math.max(0, Math.round(payload.subtotalNpr)),
    discountNpr: Math.max(0, Math.round(payload.discountNpr ?? 0)),
    totalNpr: Math.max(0, Math.round(payload.totalNpr)),
    deliveryFeeNpr:
      payload.deliveryFeeNpr != null
        ? Math.max(0, Math.round(payload.deliveryFeeNpr))
        : autoZoneDeliveryFee,
    deliveryZoneLabel: payload.deliveryZoneLabel?.trim() || zoneInfo.zoneLabel,
    promoCodeUsed: cleanPromoCode,
    promoDiscountNpr:
      cleanPromoCode && promoDiscountValue > 0 ? promoDiscountValue : undefined,
    promoLabel: payload.promoLabel?.trim() || undefined,
    affiliateCodeUsed: cleanCode,
    affiliateCommissionNpr: cleanCode
      ? resolvedCommission
      : resolvedCommission > 0
        ? resolvedCommission
        : undefined,
    commissionSettled: false,
    paymentMethod: validMethod,
    paymentCollected: false,
    paymentStatus: initialPaymentStatus,
    paymentTransactionId: payload.paymentTransactionId?.trim() || undefined,
    paymentRemarks: payload.paymentRemarks?.trim() || undefined,
    paymentReceiptUrl: safeReceiptUrl,
    paymentReceivingId: payload.paymentReceivingId?.trim() || undefined,
    paymentSubmittedAt:
      payload.paymentSubmittedAt ||
      (validMethod !== 'COD' ? formatTimestampLabel() : undefined),
    paymentGatewayMode: payload.paymentGatewayMode,
    status: 'Packing in Lab',
    courierChannel: payload.courierChannel?.trim() || zoneInfo.courierChannel,
  };

  MEMORY_ORDERS.unshift(newOrder);
  await upsertOrderToSupabase(newOrder, 'createOrderRecord');

  return { order: newOrder, updatedProducts };
}

async function restoreCancelledOrderInventoryAndAffiliate(
  existing: Order
): Promise<Product[] | undefined> {
  let updatedProducts: Product[] | undefined;

  const qtyByProductId = new Map<string, number>();
  if (Array.isArray(existing.items) && existing.items.length > 0) {
    for (const line of existing.items) {
      if (!line || typeof line.productId !== 'string') continue;
      const qty = Math.max(0, Math.round(Number(line.quantity) || 0));
      if (qty > 0) {
        qtyByProductId.set(
          line.productId,
          (qtyByProductId.get(line.productId) || 0) + qty
        );
      }
    }
  }

  const currentProducts = await listProducts();
  if (qtyByProductId.size === 0 && existing.itemsSummary) {
    const parts = existing.itemsSummary.split(/[,·]/).map((s) => s.trim());
    for (const part of parts) {
      const m = part.match(/^(\d+)\s*x\s+(.+)$/i);
      if (!m) continue;
      const qty = Math.max(0, Number(m[1]) || 0);
      const label = m[2].trim().toLowerCase();
      if (qty <= 0 || !label) continue;
      const matchProd = currentProducts.find(
        (p) =>
          p.shortName.toLowerCase() === label ||
          p.name.toLowerCase() === label ||
          p.shortName.toLowerCase().includes(label) ||
          label.includes(p.shortName.toLowerCase())
      );
      if (matchProd) {
        qtyByProductId.set(
          matchProd.id,
          (qtyByProductId.get(matchProd.id) || 0) + qty
        );
      }
    }
  }

  if (qtyByProductId.size > 0) {
    const restored = currentProducts.map((p) => {
      const addQty = qtyByProductId.get(p.id) || 0;
      if (addQty <= 0) return p;
      return {
        ...p,
        stockUnits: p.stockUnits + addQty,
      };
    });
    updatedProducts = await saveProductsCatalog(restored);
  }

  if (existing.affiliateCodeUsed) {
    const creator = await findCreatorByCode(existing.affiliateCodeUsed);
    if (creator) {
      await updateCreatorPartner(creator.creatorPartnerId, {
        orders: Math.max(0, creator.orders - 1),
        grossSalesNpr: Math.max(0, creator.grossSalesNpr - Math.round(existing.totalNpr)),
      });
    }
  }

  return updatedProducts;
}

export async function updateAdminOrder(
  orderId: string,
  updates: {
    status?: OrderStatus;
    action?: 'verify' | 'reject' | 'cod_collected';
    note?: string;
  }
): Promise<{
  order?: Order;
  updatedProducts?: Product[];
  error?: string;
  status?: number;
}> {
  const existing = await findOrderById(orderId);
  if (!existing) {
    return { status: 404, error: `Order #${orderId} not found.` };
  }

  const next: Order = { ...existing };
  const nowFormatted = formatTimestampLabel();
  let updatedProducts: Product[] | undefined;

  if (
    updates.status === 'Packing in Lab' ||
    updates.status === 'Dispatched' ||
    updates.status === 'Delivered' ||
    updates.status === 'Cancelled'
  ) {
    next.status = updates.status;
    if (updates.status === 'Cancelled' && existing.status !== 'Cancelled') {
      next.cancelledAt = nowFormatted;
      updatedProducts = await restoreCancelledOrderInventoryAndAffiliate(existing);
    }
  }

  if (updates.action === 'verify') {
    next.paymentStatus = 'verified';
    next.paymentCollected = true;
    next.paymentVerifiedAt = nowFormatted;
    next.paymentRejectionNote = undefined;
  } else if (updates.action === 'cod_collected') {
    next.paymentStatus = 'cod_collected';
    next.paymentCollected = true;
    next.paymentVerifiedAt = nowFormatted;
    next.paymentRejectionNote = undefined;
  } else if (updates.action === 'reject') {
    next.paymentStatus = 'rejected';
    next.paymentCollected = false;
    next.paymentVerifiedAt = undefined;
    next.paymentRejectionNote =
      typeof updates.note === 'string' && updates.note.trim()
        ? updates.note.trim()
        : 'Payment reference mismatch — please verify your TXN ID with CareNest support.';
  }

  // Enforce affiliate commission settlement invariant:
  // Commission settles strictly when BOTH status === 'Delivered' AND payment is verified/COD collected.
  const wasSettled = Boolean(existing.commissionSettled);
  const paymentIsFinal =
    next.paymentStatus === 'verified' || next.paymentStatus === 'cod_collected';
  const shouldBeSettled = next.status === 'Delivered' && paymentIsFinal;
  next.commissionSettled = shouldBeSettled;

  const comm = next.affiliateCommissionNpr || 0;
  const code = next.affiliateCodeUsed?.toUpperCase();

  if (code && comm > 0 && wasSettled !== shouldBeSettled) {
    const creator = await findCreatorByCode(code);
    if (creator) {
      const nextPayable = shouldBeSettled
        ? creator.payableCommissionNpr + comm
        : Math.max(0, creator.payableCommissionNpr - comm);
      await updateCreatorPartner(creator.creatorPartnerId, {
        payableCommissionNpr: nextPayable,
      });
    }
  }

  const memIdx = MEMORY_ORDERS.findIndex(
    (o) => o.id.toUpperCase() === next.id.toUpperCase()
  );
  if (memIdx >= 0) {
    MEMORY_ORDERS[memIdx] = next;
  } else {
    MEMORY_ORDERS.unshift(next);
  }

  await upsertOrderToSupabase(next, 'updateAdminOrder');

  return { order: next, updatedProducts };
}

export async function customerUpdateOrder(
  orderId: string,
  payload: {
    action: 'update_address' | 'cancel';
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    newPhone?: string;
  }
): Promise<{
  order?: Order;
  updatedProducts?: Product[];
  error?: string;
  status?: number;
}> {
  const existing = await findOrderById(orderId);
  if (!existing) {
    return { status: 404, error: `Order #${orderId} not found.` };
  }

  const inputPhone10 = payload.phone ? normalizeLast10(payload.phone) : '';
  const orderPhone10 = normalizeLast10(existing.phone);
  const phoneMatches =
    inputPhone10.length === 10 && inputPhone10 === orderPhone10;
  const emailMatches =
    Boolean(payload.email?.trim()) &&
    Boolean(existing.customerEmail?.trim()) &&
    payload.email!.trim().toLowerCase() ===
      existing.customerEmail!.trim().toLowerCase();

  if (!phoneMatches && !emailMatches) {
    return {
      status: 403,
      error:
        'Order verification failed. Provide the registered +977 mobile number or email for this order.',
    };
  }

  if (existing.status !== 'Packing in Lab') {
    return {
      status: 409,
      error: `Order #${existing.id} is already "${existing.status}" and can no longer be edited or self-cancelled.`,
    };
  }

  const next: Order = { ...existing };
  let updatedProducts: Product[] | undefined;

  if (payload.action === 'update_address') {
    const nextAddress = payload.address?.trim();
    const nextCity = payload.city?.trim();
    const candidatePhone = (payload.newPhone || payload.phone || existing.phone).trim();
    const candidate10 = normalizeLast10(candidatePhone);

    if (!nextAddress || !nextCity) {
      return {
        status: 400,
        error: 'Both delivery city/district and street/ward address are required.',
      };
    }
    if (candidate10.length !== 10 || !/^9[678]\d{8}$/.test(candidate10)) {
      return {
        status: 400,
        error: 'Enter a valid 10-digit +977 Nepal mobile number.',
      };
    }

    const offerSettings = await getOfferSettings();
    const zone = resolveNepalDeliveryZone(nextCity, offerSettings);
    next.address = nextAddress;
    next.city = nextCity;
    next.phone = candidatePhone;
    next.courierChannel = zone.courierChannel;
    next.deliveryZoneLabel = zone.zoneLabel;
  } else {
    if (
      existing.paymentStatus === 'verified' ||
      existing.paymentStatus === 'cod_collected'
    ) {
      return {
        status: 409,
        error:
          'Payments that are already verified or COD collected cannot be self-cancelled. Please contact CareNest support.',
      };
    }
    next.status = 'Cancelled';
    next.cancelledAt = formatTimestampLabel();
    updatedProducts = await restoreCancelledOrderInventoryAndAffiliate(existing);
  }

  const memIdx = MEMORY_ORDERS.findIndex(
    (o) => o.id.toUpperCase() === next.id.toUpperCase()
  );
  if (memIdx >= 0) {
    MEMORY_ORDERS[memIdx] = next;
  } else {
    MEMORY_ORDERS.unshift(next);
  }

  await upsertOrderToSupabase(next, 'customerUpdateOrder');

  return { order: next, updatedProducts };
}

// ---- Shoppers Repository ----

export async function findShopperByIdentifier(
  identifier: string
): Promise<StoredShopper | null> {
  await ensureSupabaseSeeded();
  const cleanLower = identifier.trim().toLowerCase();
  const digits = cleanLower.replace(/\D/g, '');

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { data, error } = await supabase.from('shoppers').select('*');
      if (error) throw error;
      if (Array.isArray(data)) {
        const mapped = data.map((r) => mapShopperRow(r as AnyRow));
        const match = mapped.find(
          (s) =>
            s.email.toLowerCase() === cleanLower ||
            (digits.length >= 10 &&
              normalizeLast10(s.phone) === digits.slice(-10))
        );
        return match ?? null;
      }
    } catch (err) {
      warnSupabaseFallback('findShopperByIdentifier', err);
    }
  }

  return (
    MEMORY_SHOPPERS.find(
      (s) =>
        s.email.toLowerCase() === cleanLower ||
        (digits.length >= 10 &&
          normalizeLast10(s.phone) === digits.slice(-10))
    ) ?? null
  );
}

export async function createShopperAccount(payload: {
  fullName: string;
  email: string;
  phone: string;
  city?: string;
  address: string;
  skinFocus?: string;
  primaryGoal?: string;
  preferredPayment?: PaymentMethod;
  preferredWallet?: PaymentMethod;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  password: string;
}): Promise<{ shopper?: ShopperProfile; error?: string; status?: number }> {
  await ensureSupabaseSeeded();

  const cleanEmail = payload.email.trim().toLowerCase();
  const cleanPhone = payload.phone.trim();
  const cleanName = payload.fullName.trim();
  const cleanAddr = payload.address.trim();

  if (
    !cleanName ||
    !cleanEmail ||
    !cleanPhone ||
    !cleanAddr ||
    typeof payload.password !== 'string' ||
    payload.password.length < 8
  ) {
    return {
      status: 400,
      error:
        'All shopper profile fields and an 8+ character password are required.',
    };
  }

  if (
    cleanEmail === 'admin@carenest.com.np' ||
    cleanEmail === 'admin@carenest.np'
  ) {
    return { status: 403, error: 'This email address is reserved.' };
  }

  const byEmail = await findShopperByIdentifier(cleanEmail);
  const byPhone = await findShopperByIdentifier(cleanPhone);
  if (byEmail || byPhone) {
    return {
      status: 409,
      error:
        'An account with this email or mobile number already exists. Please sign in.',
    };
  }

  const isEmailVerified = VERIFIED_EMAILS.has(cleanEmail);

  const resolvedPaymentInput = payload.preferredPayment ?? payload.preferredWallet;
  const resolvedPayment: PaymentMethod =
    resolvedPaymentInput === 'Khalti' ||
    resolvedPaymentInput === 'Kumari Bank' ||
    resolvedPaymentInput === 'COD'
      ? resolvedPaymentInput
      : 'eSewa';

  const resolvedGoal =
    payload.skinFocus?.trim() ||
    payload.primaryGoal?.trim() ||
    'General Botanical Care';

  const created: StoredShopper = {
    id: `shp-${Date.now()}`,
    fullName: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    city: payload.city?.trim() || 'Lalitpur',
    address: cleanAddr,
    skinFocus: resolvedGoal,
    preferredPayment: resolvedPayment,
    emailVerified: isEmailVerified,
    memberSince: 'Nov 2026',
    passwordHash: hashSecret(payload.password),
  };

  MEMORY_SHOPPERS.push(created);

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { error } = await supabase
        .from('shoppers')
        .insert(toShopperRow(created));
      if (error) throw error;
    } catch (err) {
      warnSupabaseFallback('createShopperAccount', err);
    }
  }

  return { shopper: sanitizeShopper(created) };
}

export async function updateShopperProfileRecord(
  email: string,
  updates: Partial<ShopperProfile>
): Promise<ShopperProfile | null> {
  const existing = await findShopperByIdentifier(email);
  if (!existing) return null;

  const nextPhone = updates.phone?.trim() || existing.phone;
  const serverVerifiedEmail = VERIFIED_EMAILS.has(existing.email.toLowerCase());

  const next: StoredShopper = {
    ...existing,
    fullName: updates.fullName?.trim() || existing.fullName,
    phone: nextPhone,
    city: updates.city?.trim() || existing.city,
    address: updates.address?.trim() || existing.address,
    skinFocus:
      updates.skinFocus !== undefined
        ? updates.skinFocus.trim() || existing.skinFocus
        : existing.skinFocus,
    preferredPayment: updates.preferredPayment ?? existing.preferredPayment,
    emailVerified: Boolean(existing.emailVerified || serverVerifiedEmail),
  };

  if (next.emailVerified) VERIFIED_EMAILS.add(next.email.toLowerCase());

  const memIdx = MEMORY_SHOPPERS.findIndex((s) => s.id === next.id);
  if (memIdx >= 0) {
    MEMORY_SHOPPERS[memIdx] = next;
  } else {
    MEMORY_SHOPPERS.push(next);
  }

  if (supabase && !supabaseUnavailableWarned) {
    try {
      const { error } = await supabase
        .from('shoppers')
        .upsert(toShopperRow(next));
      if (error) throw error;
    } catch (err) {
      warnSupabaseFallback('updateShopperProfileRecord', err);
    }
  }

  return sanitizeShopper(next);
}

// ---- Offers, Promo Codes & Store Offer Settings Repository ----

function mapPromoRow(row: AnyRow): PromoOffer {
  const rawType = toStr(row.discount_type ?? row.discountType, 'percentage');
  const discountType: PromoDiscountType =
    rawType === 'flat_npr' || rawType === 'free_shipping'
      ? rawType
      : 'percentage';

  return {
    id: toStr(row.id),
    code: toStr(row.code).toUpperCase(),
    title: toStr(row.title),
    discountType,
    discountValue:
      discountType === 'free_shipping'
        ? 0
        : Math.max(0, toNum(row.discount_value ?? row.discountValue, 10)),
    minSubtotalNpr: Math.max(
      0,
      toNum(row.min_subtotal_npr ?? row.minSubtotalNpr, 0)
    ),
    usageLimit:
      row.usage_limit != null || row.usageLimit != null
        ? Math.max(1, toNum(row.usage_limit ?? row.usageLimit, 1))
        : undefined,
    expiresAt:
      (row.expires_at ?? row.expiresAt)
        ? toStr(row.expires_at ?? row.expiresAt)
        : undefined,
    active: toBool(row.active, true),
    showInBanner: toBool(row.show_in_banner ?? row.showInBanner, false),
    bannerText:
      (row.banner_text ?? row.bannerText)
        ? toStr(row.banner_text ?? row.bannerText)
        : undefined,
    redemptionCount: Math.max(
      0,
      toNum(row.redemption_count ?? row.redemptionCount, 0)
    ),
    totalDiscountGivenNpr: Math.max(
      0,
      toNum(row.total_discount_given_npr ?? row.totalDiscountGivenNpr, 0)
    ),
    createdAt: toStr(row.created_at ?? row.createdAt, formatCurrentDateLabel()),
  };
}

function toPromoRow(promo: PromoOffer): AnyRow {
  return {
    id: promo.id,
    code: promo.code.trim().toUpperCase(),
    title: promo.title.trim(),
    discount_type: promo.discountType,
    discount_value:
      promo.discountType === 'free_shipping'
        ? 0
        : Math.max(0, Math.round(promo.discountValue)),
    min_subtotal_npr: Math.max(0, Math.round(promo.minSubtotalNpr)),
    usage_limit:
      promo.usageLimit != null && promo.usageLimit > 0
        ? Math.round(promo.usageLimit)
        : null,
    expires_at: promo.expiresAt?.trim() || null,
    active: Boolean(promo.active),
    show_in_banner: Boolean(promo.showInBanner),
    banner_text: promo.bannerText?.trim() || null,
    redemption_count: Math.max(0, Math.round(promo.redemptionCount)),
    total_discount_given_npr: Math.max(
      0,
      Math.round(promo.totalDiscountGivenNpr)
    ),
    created_at: promo.createdAt || formatCurrentDateLabel(),
  };
}

function mapOfferSettingsRow(row: AnyRow): StoreOfferSettings {
  return {
    freeGiftThresholdNpr: Math.max(
      0,
      toNum(row.free_gift_threshold_npr ?? row.freeGiftThresholdNpr, 2500)
    ),
    freeGiftLabel: toStr(
      row.free_gift_label ?? row.freeGiftLabel,
      'Free Chitwan Lab Travel Rose Mist'
    ),
    freeDeliveryThresholdNpr: Math.max(
      0,
      toNum(row.free_delivery_threshold_npr ?? row.freeDeliveryThresholdNpr, 1500)
    ),
    deliveryFeeNpr: Math.max(
      0,
      toNum(row.delivery_fee_npr ?? row.deliveryFeeNpr, 150)
    ),
    valleyFeeNpr: Math.max(
      0,
      toNum(
        row.valley_fee_npr ?? row.valleyFeeNpr,
        MEMORY_OFFER_SETTINGS.valleyFeeNpr ?? 100
      )
    ),
    regionalFeeNpr: Math.max(
      0,
      toNum(
        row.regional_fee_npr ?? row.regionalFeeNpr,
        MEMORY_OFFER_SETTINGS.regionalFeeNpr ?? 120
      )
    ),
    outsideValleyFeeNpr: Math.max(
      0,
      toNum(
        row.outside_valley_fee_npr ?? row.outsideValleyFeeNpr,
        MEMORY_OFFER_SETTINGS.outsideValleyFeeNpr ?? 180
      )
    ),
  };
}

async function ensureOffersSeeded(): Promise<void> {
  if (
    !supabase ||
    supabaseUnavailableWarned ||
    supabaseOffersUnavailable ||
    supabaseOffersSeededOnce
  ) {
    return;
  }
  supabaseOffersSeededOnce = true;

  try {
    const [promoRes, setRes] = await Promise.all([
      supabase.from('promo_offers').select('id', { count: 'exact', head: true }),
      supabase.from('store_settings').select('id', { count: 'exact', head: true }),
    ]);

    if (promoRes.error || setRes.error) {
      supabaseOffersUnavailable = true;
      return;
    }

    if ((promoRes.count ?? 0) === 0) {
      await supabase
        .from('promo_offers')
        .upsert(MEMORY_PROMOS.map((p) => toPromoRow(p)));
    }
    if ((setRes.count ?? 0) === 0) {
      await supabase.from('store_settings').upsert({
        id: 'default',
        free_gift_threshold_npr: MEMORY_OFFER_SETTINGS.freeGiftThresholdNpr,
        free_gift_label: MEMORY_OFFER_SETTINGS.freeGiftLabel,
        free_delivery_threshold_npr: MEMORY_OFFER_SETTINGS.freeDeliveryThresholdNpr,
        delivery_fee_npr: MEMORY_OFFER_SETTINGS.deliveryFeeNpr,
        updated_at: new Date().toISOString(),
      });
    }
  } catch {
    supabaseOffersUnavailable = true;
  }
}

export async function listPromos(): Promise<PromoOffer[]> {
  await ensureOffersSeeded();
  if (supabase && !supabaseUnavailableWarned && !supabaseOffersUnavailable) {
    try {
      const { data, error } = await supabase
        .from('promo_offers')
        .select('*')
        .order('inserted_at', { ascending: false });
      if (error) throw error;
      if (Array.isArray(data)) {
        return data.map((r) => mapPromoRow(r as AnyRow));
      }
    } catch {
      supabaseOffersUnavailable = true;
    }
  }
  return MEMORY_PROMOS;
}

export async function getOfferSettings(): Promise<StoreOfferSettings> {
  await ensureOffersSeeded();
  if (supabase && !supabaseUnavailableWarned && !supabaseOffersUnavailable) {
    try {
      const { data, error } = await supabase
        .from('store_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      if (error) throw error;
      if (data) return mapOfferSettingsRow(data as AnyRow);
    } catch {
      supabaseOffersUnavailable = true;
    }
  }
  return MEMORY_OFFER_SETTINGS;
}

export async function saveOfferSettings(
  settings: Partial<StoreOfferSettings>
): Promise<StoreOfferSettings> {
  await ensureOffersSeeded();
  const current = await getOfferSettings();
  const next: StoreOfferSettings = {
    freeGiftThresholdNpr:
      settings.freeGiftThresholdNpr != null
        ? Math.max(0, Math.round(Number(settings.freeGiftThresholdNpr) || 0))
        : current.freeGiftThresholdNpr,
    freeGiftLabel:
      typeof settings.freeGiftLabel === 'string' && settings.freeGiftLabel.trim()
        ? settings.freeGiftLabel.trim()
        : current.freeGiftLabel,
    freeDeliveryThresholdNpr:
      settings.freeDeliveryThresholdNpr != null
        ? Math.max(0, Math.round(Number(settings.freeDeliveryThresholdNpr) || 0))
        : current.freeDeliveryThresholdNpr,
    deliveryFeeNpr:
      settings.deliveryFeeNpr != null
        ? Math.max(0, Math.round(Number(settings.deliveryFeeNpr) || 0))
        : current.deliveryFeeNpr,
    valleyFeeNpr:
      settings.valleyFeeNpr != null
        ? Math.max(0, Math.round(Number(settings.valleyFeeNpr) || 0))
        : current.valleyFeeNpr ?? 100,
    regionalFeeNpr:
      settings.regionalFeeNpr != null
        ? Math.max(0, Math.round(Number(settings.regionalFeeNpr) || 0))
        : current.regionalFeeNpr ?? 120,
    outsideValleyFeeNpr:
      settings.outsideValleyFeeNpr != null
        ? Math.max(0, Math.round(Number(settings.outsideValleyFeeNpr) || 0))
        : current.outsideValleyFeeNpr ?? 180,
  };

  MEMORY_OFFER_SETTINGS = next;

  if (supabase && !supabaseUnavailableWarned && !supabaseOffersUnavailable) {
    try {
      const { error } = await supabase.from('store_settings').upsert({
        id: 'default',
        free_gift_threshold_npr: next.freeGiftThresholdNpr,
        free_gift_label: next.freeGiftLabel,
        free_delivery_threshold_npr: next.freeDeliveryThresholdNpr,
        delivery_fee_npr: next.deliveryFeeNpr,
        valley_fee_npr: next.valleyFeeNpr,
        regional_fee_npr: next.regionalFeeNpr,
        outside_valley_fee_npr: next.outsideValleyFeeNpr,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (msg.includes('column') || msg.includes('schema') || error.code === 'PGRST204') {
          await supabase.from('store_settings').upsert({
            id: 'default',
            free_gift_threshold_npr: next.freeGiftThresholdNpr,
            free_gift_label: next.freeGiftLabel,
            free_delivery_threshold_npr: next.freeDeliveryThresholdNpr,
            delivery_fee_npr: next.deliveryFeeNpr,
            updated_at: new Date().toISOString(),
          });
        } else {
          throw error;
        }
      }
    } catch {
      supabaseOffersUnavailable = true;
    }
  }

  return next;
}

export async function createPromoOffer(payload: {
  code: string;
  title: string;
  discountType: PromoDiscountType;
  discountValue: number;
  minSubtotalNpr?: number;
  usageLimit?: number;
  expiresAt?: string;
  active?: boolean;
  showInBanner?: boolean;
  bannerText?: string;
}): Promise<{ promo?: PromoOffer; error?: string; status?: number }> {
  await ensureOffersSeeded();
  const cleanCode = (payload.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  const cleanTitle = (payload.title || '').trim();

  if (!cleanCode || cleanCode.length < 3 || !cleanTitle) {
    return {
      status: 400,
      error: 'Promo code (3+ characters) and campaign title are required.',
    };
  }

  const existing = await listPromos();
  if (existing.some((p) => p.code.toUpperCase() === cleanCode)) {
    return {
      status: 409,
      error: `Promo code ${cleanCode} already exists.`,
    };
  }

  const validType: PromoDiscountType =
    payload.discountType === 'flat_npr' ||
    payload.discountType === 'free_shipping'
      ? payload.discountType
      : 'percentage';

  const sanitizedValue =
    validType === 'free_shipping'
      ? 0
      : validType === 'percentage'
        ? Math.min(99, Math.max(1, Math.round(Number(payload.discountValue) || 10)))
        : Math.max(1, Math.round(Number(payload.discountValue) || 100));

  const created: PromoOffer = {
    id: `promo-${cleanCode.toLowerCase()}-${Date.now().toString().slice(-4)}`,
    code: cleanCode,
    title: cleanTitle,
    discountType: validType,
    discountValue: sanitizedValue,
    minSubtotalNpr: Math.max(0, Math.round(Number(payload.minSubtotalNpr) || 0)),
    usageLimit:
      payload.usageLimit != null && Number(payload.usageLimit) > 0
        ? Math.round(Number(payload.usageLimit))
        : undefined,
    expiresAt: payload.expiresAt?.trim() || undefined,
    active: payload.active !== undefined ? Boolean(payload.active) : true,
    showInBanner: Boolean(payload.showInBanner),
    bannerText: payload.bannerText?.trim() || undefined,
    redemptionCount: 0,
    totalDiscountGivenNpr: 0,
    createdAt: formatCurrentDateLabel(),
  };

  MEMORY_PROMOS.unshift(created);

  if (supabase && !supabaseUnavailableWarned && !supabaseOffersUnavailable) {
    try {
      const { error } = await supabase
        .from('promo_offers')
        .insert(toPromoRow(created));
      if (error) throw error;
    } catch {
      supabaseOffersUnavailable = true;
    }
  }

  return { promo: created };
}

export async function updatePromoOffer(
  idOrCode: string,
  updates: Partial<PromoOffer>
): Promise<{ promo?: PromoOffer; error?: string; status?: number }> {
  await ensureOffersSeeded();
  const cleanKey = idOrCode.trim().toUpperCase();
  const list = await listPromos();
  const target =
    list.find(
      (p) => p.id.toUpperCase() === cleanKey || p.code.toUpperCase() === cleanKey
    ) ?? null;

  if (!target) {
    return { status: 404, error: 'Promo campaign not found.' };
  }

  const nextType: PromoDiscountType =
    updates.discountType === 'percentage' ||
    updates.discountType === 'flat_npr' ||
    updates.discountType === 'free_shipping'
      ? updates.discountType
      : target.discountType;

  const rawValue =
    updates.discountValue !== undefined
      ? Number(updates.discountValue)
      : target.discountValue;

  const nextValue =
    nextType === 'free_shipping'
      ? 0
      : nextType === 'percentage'
        ? Math.min(99, Math.max(1, Math.round(rawValue || 10)))
        : Math.max(1, Math.round(rawValue || 100));

  const nextCode =
    typeof updates.code === 'string' && updates.code.trim()
      ? updates.code
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
      : target.code;

  const next: PromoOffer = {
    ...target,
    code: nextCode || target.code,
    title:
      typeof updates.title === 'string' && updates.title.trim()
        ? updates.title.trim()
        : target.title,
    discountType: nextType,
    discountValue: nextValue,
    minSubtotalNpr:
      updates.minSubtotalNpr !== undefined
        ? Math.max(0, Math.round(Number(updates.minSubtotalNpr) || 0))
        : target.minSubtotalNpr,
    usageLimit:
      updates.usageLimit === undefined
        ? target.usageLimit
        : updates.usageLimit && Number(updates.usageLimit) > 0
          ? Math.round(Number(updates.usageLimit))
          : undefined,
    expiresAt:
      updates.expiresAt === undefined
        ? target.expiresAt
        : updates.expiresAt?.trim() || undefined,
    active: updates.active !== undefined ? Boolean(updates.active) : target.active,
    showInBanner:
      updates.showInBanner !== undefined
        ? Boolean(updates.showInBanner)
        : target.showInBanner,
    bannerText:
      updates.bannerText === undefined
        ? target.bannerText
        : updates.bannerText?.trim() || undefined,
    redemptionCount:
      updates.redemptionCount !== undefined
        ? Math.max(0, Math.round(Number(updates.redemptionCount) || 0))
        : target.redemptionCount,
    totalDiscountGivenNpr:
      updates.totalDiscountGivenNpr !== undefined
        ? Math.max(0, Math.round(Number(updates.totalDiscountGivenNpr) || 0))
        : target.totalDiscountGivenNpr,
  };

  const memIdx = MEMORY_PROMOS.findIndex((p) => p.id === target.id);
  if (memIdx >= 0) {
    MEMORY_PROMOS[memIdx] = next;
  } else {
    MEMORY_PROMOS.unshift(next);
  }

  if (supabase && !supabaseUnavailableWarned && !supabaseOffersUnavailable) {
    try {
      const { error } = await supabase
        .from('promo_offers')
        .upsert(toPromoRow(next));
      if (error) throw error;
    } catch {
      supabaseOffersUnavailable = true;
    }
  }

  return { promo: next };
}

export async function deletePromoOffer(
  idOrCode: string
): Promise<{ deleted: boolean }> {
  await ensureOffersSeeded();
  const cleanKey = idOrCode.trim().toUpperCase();
  const idx = MEMORY_PROMOS.findIndex(
    (p) => p.id.toUpperCase() === cleanKey || p.code.toUpperCase() === cleanKey
  );
  const matchedId = idx >= 0 ? MEMORY_PROMOS[idx].id : idOrCode;
  if (idx >= 0) {
    MEMORY_PROMOS.splice(idx, 1);
  }

  if (supabase && !supabaseUnavailableWarned && !supabaseOffersUnavailable) {
    try {
      await supabase.from('promo_offers').delete().eq('id', matchedId);
    } catch {
      supabaseOffersUnavailable = true;
    }
  }

  return { deleted: true };
}

export async function recordPromoRedemption(
  promoCode: string,
  discountAppliedNpr: number
): Promise<void> {
  const cleanCode = promoCode.trim().toUpperCase();
  if (!cleanCode) return;
  const list = await listPromos();
  const target = list.find((p) => p.code.toUpperCase() === cleanCode);
  if (!target) return;

  await updatePromoOffer(target.id, {
    redemptionCount: target.redemptionCount + 1,
    totalDiscountGivenNpr:
      target.totalDiscountGivenNpr + Math.max(0, Math.round(discountAppliedNpr)),
  });
}

// ---- Batch HPLC COA Repository ----

export async function listBatches(): Promise<BatchPassport[]> {
  return MEMORY_BATCHES;
}

export async function upsertBatchPassport(
  payload: Partial<BatchPassport>
): Promise<{ batch?: BatchPassport; batches: BatchPassport[]; error?: string; status?: number }> {
  const cleanCode = (payload.batchCode || '').trim().toUpperCase();
  const cleanCoa = (payload.coaNumber || '').trim();
  const cleanTitle = (payload.title || '').trim();
  const cleanProduct = (payload.productName || '').trim();

  if (!cleanCode || !cleanCoa || !cleanTitle || !cleanProduct) {
    return {
      status: 400,
      error: 'Batch Code, COA Number, Title, and Product Name are required.',
      batches: MEMORY_BATCHES,
    };
  }

  const peaks =
    Array.isArray(payload.hplcPeaks) && payload.hplcPeaks.length > 0
      ? payload.hplcPeaks
          .filter((pk) => pk && typeof pk.compound === 'string' && pk.compound.trim())
          .map((pk) => ({
            compound: pk.compound.trim(),
            retentionMin: Math.max(0.1, Number(pk.retentionMin) || 3.0),
            intensityPct: Math.min(100, Math.max(1, Number(pk.intensityPct) || 85)),
            wavelengthNm: Math.max(190, Math.round(Number(pk.wavelengthNm) || 280)),
          }))
      : [
          {
            compound: 'Standardized Active Peak A',
            retentionMin: 4.12,
            intensityPct: 96,
            wavelengthNm: 280,
          },
          {
            compound: 'Botanical Polyphenol Peak B',
            retentionMin: 7.45,
            intensityPct: 89,
            wavelengthNm: 325,
          },
        ];

  const batch: BatchPassport = {
    batchCode: cleanCode,
    coaNumber: cleanCoa,
    title: cleanTitle,
    productName: cleanProduct,
    origin: payload.origin?.trim() || 'Chitwan & Western Nepal Botanicals',
    formulatedBy:
      payload.formulatedBy?.trim() ||
      'Phytomax Care Pvt. Ltd. · Bharatpur-16, Chitwan (Contract 3P)',
    activeComplex:
      payload.activeComplex?.trim() || 'Standardized Phytomax Herbal Complex',
    labStatus:
      payload.labStatus?.trim() ||
      'HPLC Purity & Stability Verified — Ready for Nepal Distribution',
    validUntil: payload.validUntil?.trim() || 'Oct 2028',
    activeAssay: payload.activeAssay?.trim() || '99.1% HPLC Standardized',
    phBalance: payload.phBalance?.trim() || 'pH 5.5',
    heavyMetals: payload.heavyMetals?.trim() || 'Below LOD (< 0.01 ppm)',
    microbialCount: payload.microbialCount?.trim() || 'Sterile (< 10 CFU/g)',
    hplcPeaks: peaks,
  };

  const idx = MEMORY_BATCHES.findIndex(
    (b) => b.batchCode.toUpperCase() === cleanCode
  );
  if (idx >= 0) {
    MEMORY_BATCHES[idx] = batch;
  } else {
    MEMORY_BATCHES.unshift(batch);
  }

  return { batch, batches: MEMORY_BATCHES };
}

export async function deleteBatchPassport(batchCode: string): Promise<{
  deleted: boolean;
  batches: BatchPassport[];
  error?: string;
  status?: number;
}> {
  const cleanCode = batchCode.trim().toUpperCase();
  const idx = MEMORY_BATCHES.findIndex(
    (b) => b.batchCode.toUpperCase() === cleanCode
  );
  if (idx < 0) {
    return {
      status: 404,
      deleted: false,
      error: `Batch ${cleanCode} not found.`,
      batches: MEMORY_BATCHES,
    };
  }
  MEMORY_BATCHES.splice(idx, 1);
  return { deleted: true, batches: MEMORY_BATCHES };
}

// ---- Verified Buyer Reviews Repository ----

export async function listReviews(): Promise<Review[]> {
  return MEMORY_REVIEWS;
}

export async function createVerifiedReview(payload: {
  author: string;
  location?: string;
  rating: number;
  productId: string;
  skinType?: ReviewSkinType;
  verifiedOrderId: string;
  phone?: string;
  email?: string;
  comment: string;
}): Promise<{ review?: Review; error?: string; status?: number }> {
  const cleanOrderId = (payload.verifiedOrderId || '')
    .trim()
    .replace(/^#/, '')
    .toUpperCase();
  const cleanAuthor = (payload.author || '').trim();
  const cleanComment = (payload.comment || '').trim();
  const cleanProductId = (payload.productId || '').trim();
  const rating = Math.min(5, Math.max(1, Math.round(Number(payload.rating) || 5)));

  if (!cleanOrderId || !cleanAuthor || !cleanComment || !cleanProductId) {
    return {
      status: 400,
      error: 'Order ID, your name, formulation, and review comment are required.',
    };
  }

  const order = await findOrderById(cleanOrderId);
  if (!order) {
    return {
      status: 404,
      error: `Order #${cleanOrderId} was not found. Only verified CareNest deliveries can post reviews.`,
    };
  }
  if (order.status !== 'Delivered') {
    return {
      status: 403,
      error: `Order #${order.id} is currently "${order.status}". Reviews unlock once your order is Delivered.`,
    };
  }

  const phone10 = payload.phone ? normalizeLast10(payload.phone) : '';
  const phoneMatches =
    phone10.length === 10 && phone10 === normalizeLast10(order.phone);
  const emailMatches =
    Boolean(payload.email?.trim()) &&
    Boolean(order.customerEmail?.trim()) &&
    payload.email!.trim().toLowerCase() ===
      order.customerEmail!.trim().toLowerCase();

  if (!phoneMatches && !emailMatches) {
    return {
      status: 403,
      error:
        'Verification failed: the mobile number or email does not match the Delivered order.',
    };
  }

  const validSkinType: ReviewSkinType =
    payload.skinType === 'Oily & Acne-Prone' ||
    payload.skinType === 'Dry & Sensitive' ||
    payload.skinType === 'Melasma & Sun Care' ||
    payload.skinType === 'Hair & Scalp'
      ? payload.skinType
      : 'All Skin Types';

  const created: Review = {
    id: `r-${Date.now()}`,
    author: cleanAuthor,
    location: payload.location?.trim() || order.city || 'Kathmandu',
    rating,
    date: 'Just now',
    productId: cleanProductId,
    skinType: validSkinType,
    verifiedOrderId: order.id,
    comment: cleanComment,
    helpfulCount: 1,
    verified: true,
  };

  MEMORY_REVIEWS.unshift(created);
  return { review: created };
}

export async function toggleHelpfulReview(
  reviewId: string
): Promise<{ review?: Review; error?: string; status?: number }> {
  const idx = MEMORY_REVIEWS.findIndex((r) => r.id === reviewId);
  if (idx < 0) {
    return { status: 404, error: 'Review not found.' };
  }
  const current = MEMORY_REVIEWS[idx];
  const nextVoted = !current.helpfulVoted;
  const next: Review = {
    ...current,
    helpfulVoted: nextVoted,
    helpfulCount: Math.max(0, current.helpfulCount + (nextVoted ? 1 : -1)),
  };
  MEMORY_REVIEWS[idx] = next;
  return { review: next };
}

// ---- Creator Withdrawal & Admin Payout Approval Queue ----

export async function listPayoutRequests(
  creatorPartnerId?: string
): Promise<CreatorPayoutRecord[]> {
  if (!creatorPartnerId) return MEMORY_PAYOUTS;
  const target = creatorPartnerId.trim().toUpperCase();
  return MEMORY_PAYOUTS.filter(
    (p) => (p.creatorPartnerId || '').toUpperCase() === target
  );
}

export async function createCreatorPayoutRequest(
  creatorPartnerId: string,
  payload: {
    channel: 'eSewa' | 'Khalti';
    walletId: string;
    amountNpr: number;
  }
): Promise<{
  payout?: CreatorPayoutRecord;
  affiliate?: AdminAffiliateAccount;
  error?: string;
  status?: number;
}> {
  const creator = await findCreatorByLogin(creatorPartnerId);
  if (!creator) {
    return { status: 404, error: 'Creator Partner account not found.' };
  }
  if (creator.status !== 'Active') {
    return {
      status: 403,
      error: 'Only Active Creator Partner accounts can request withdrawals.',
    };
  }

  const channel: 'eSewa' | 'Khalti' =
    payload.channel === 'Khalti' ? 'Khalti' : 'eSewa';
  const walletId = (payload.walletId || '').trim();
  const amountNpr = Math.round(Number(payload.amountNpr) || 0);

  if (walletId.length < 5) {
    return {
      status: 400,
      error: `Enter your valid ${channel} wallet ID / Nepal mobile number.`,
    };
  }
  if (amountNpr < 1000) {
    return {
      status: 400,
      error: 'Minimum CareNest creator withdrawal threshold is NPR 1,000.',
    };
  }
  if (amountNpr > creator.payableCommissionNpr) {
    return {
      status: 409,
      error: `Requested NPR ${amountNpr.toLocaleString()} exceeds available settled balance (NPR ${creator.payableCommissionNpr.toLocaleString()}).`,
    };
  }

  const nextBalance = Math.max(0, creator.payableCommissionNpr - amountNpr);
  const updated = await updateCreatorPartner(creator.creatorPartnerId, {
    payableCommissionNpr: nextBalance,
  });

  const payout: CreatorPayoutRecord = {
    id: `pay-${Date.now().toString().slice(-6)}`,
    creatorPartnerId: creator.creatorPartnerId,
    creatorName: creator.name,
    date: formatCurrentDateLabel(),
    channel,
    walletId,
    amountNpr,
    reference: `REQ-${channel.toUpperCase().slice(0, 3)}-${Math.floor(1000 + Math.random() * 9000)}`,
    status: 'Queued',
  };

  MEMORY_PAYOUTS.unshift(payout);

  return {
    payout,
    affiliate: updated.creator,
  };
}

export async function resolveAdminPayoutRequest(
  payoutId: string,
  payload: {
    action: 'mark_paid' | 'reject';
    reference?: string;
    adminNote?: string;
  }
): Promise<{
  payout?: CreatorPayoutRecord;
  affiliate?: AdminAffiliateAccount;
  error?: string;
  status?: number;
}> {
  const idx = MEMORY_PAYOUTS.findIndex((p) => p.id === payoutId);
  if (idx < 0) {
    return { status: 404, error: 'Payout request not found.' };
  }
  const existing = MEMORY_PAYOUTS[idx];
  if (existing.status !== 'Queued') {
    return {
      status: 409,
      error: `Payout ${existing.id} is already finalized as "${existing.status}".`,
    };
  }

  let updatedCreator: AdminAffiliateAccount | undefined;
  if (payload.action === 'mark_paid') {
    const cleanRef = (payload.reference || '').trim() || existing.reference;
    const next: CreatorPayoutRecord = {
      ...existing,
      status: 'Paid',
      reference: cleanRef,
      paidAt: formatTimestampLabel(),
      adminNote: payload.adminNote?.trim() || 'Disbursed by CareNest Finance',
    };
    MEMORY_PAYOUTS[idx] = next;
    if (existing.creatorPartnerId) {
      const c = await findCreatorByLogin(existing.creatorPartnerId);
      if (c) updatedCreator = sanitizeCreator(c);
    }
    return { payout: next, affiliate: updatedCreator };
  }

  // Reject and refund back to creator's payableCommissionNpr
  const next: CreatorPayoutRecord = {
    ...existing,
    status: 'Rejected',
    adminNote:
      payload.adminNote?.trim() ||
      'Wallet ID mismatch or compliance hold — refunded to payable balance.',
  };
  MEMORY_PAYOUTS[idx] = next;

  if (existing.creatorPartnerId) {
    const c = await findCreatorByLogin(existing.creatorPartnerId);
    if (c) {
      const refunded = await updateCreatorPartner(c.creatorPartnerId, {
        payableCommissionNpr: c.payableCommissionNpr + existing.amountNpr,
      });
      updatedCreator = refunded.creator;
    }
  }

  return { payout: next, affiliate: updatedCreator };
}


