import 'dotenv/config';
import crypto from 'crypto';
import express, { Express, Request, Response } from 'express';
import {
  GoogleGenAI,
  ThinkingLevel,
} from '@google/genai';
import {
  createCreatorPartner,
  createCreatorPayoutRequest,
  createOrderRecord,
  createOtpChallenge,
  createPromoOffer,
  createShopperAccount,
  createVerifiedReview,
  customerUpdateOrder,
  deleteBatchPassport,
  deleteCreatorProductCommission,
  deleteProductRecord,
  deletePromoOffer,
  ensureSupabaseSeeded,
  findCreatorByLogin,
  findOrderById,
  findShopperByIdentifier,
  getOfferSettings,
  getPersistenceMode,
  hashSecret,
  isSafeReceiptDataUrl,
  listBatches,
  listCreatorProductCommissions,
  listCreators,
  listOrders,
  listPayoutRequests,
  listProducts,
  listPromos,
  listReviews,
  normalizeLast10,
  OtpChannel,
  resolveAdminPayoutRequest,
  sanitizeCreator,
  sanitizeShopper,
  saveOfferSettings,
  saveProductsCatalog,
  toggleHelpfulReview,
  updateAdminOrder,
  updateCreatorPartner,
  updatePromoOffer,
  updateShopperProfileRecord,
  upsertBatchPassport,
  upsertCreatorProductCommission,
  upsertSingleProduct,
  verifyOtpChallenge,
  verifySecret,
} from './carenestDb.ts';
import type { Order } from '../types.ts';

export type ChatMode = 'fast' | 'general' | 'interactive' | 'deep';
export type PortalContext = 'store' | 'shopper' | 'creator' | 'admin';

const MODEL_BY_MODE: Record<ChatMode, string> = {
  fast: 'gemini-3.1-flash-lite',
  general: 'gemini-4-hydrogen',
  interactive: 'gemini-4-hydrogen',
  deep: 'gemini-4-hydrogen',
};

const THINKING_BY_MODE: Record<ChatMode, ThinkingLevel> = {
  fast: ThinkingLevel.MINIMAL,
  general: ThinkingLevel.LOW,
  interactive: ThinkingLevel.HIGH,
  deep: ThinkingLevel.XHIGH,
};

const SKINAID_KNOWLEDGE = `
Brand & Platform: Skin AID by CareNest — Official CareNest e-commerce platform and creator affiliate program selling Skin AID products manufactured under contract by 3rd-party manufacturer Phytomax Care Pvt. Ltd. (Bharatpur-16, Chitwan, Nepal).
Products (NPR):
1. SkinAid Herbo-Mineral Tinted Ultra Light Face Sunscreen (50 gm, NPR 1,450, Batch SA-26-501): SPF 50+, PA+++ UVA/UVB/Blue Light, zero white cast, Niacinamide, Manjistha, Jethi Madhu, Ashwagandha, Brahmi, Turmeric, Green Tea.
2. SkinAid Herbal Foaming Face Wash (100 ml, NPR 890, Batch SA-26-104): pH 5.5, Niacinamide 3%, SAP Vitamin C 1.5%, Ashwagandha, Neem, Moringa, Rhododendron, Calendula.
3. SkinAid Skin Repairing Toner (100 ml, NPR 950, Batch SA-26-209): -38% TEWL barrier repair, 2% Salix alba (willow bark), 1.2% Centella madecassoside, Witch Hazel, Rosemary, Moringa.
4. SkinAid Anti Ageing Skin Repairing Night Cream (50 gm, NPR 1,650, Batch SA-26-312): Vitamin E, skin-repairing peptides, Rice Bran Ferulic Acid, Pomegranate Ellagic Acid, Willow Bark.
5. SkinAid Radiant & Purifying Cleansing Milk (200 ml, NPR 1,150, Batch SA-26-118): Anti-pollution emulsion, Niacinamide, Vitamin C, Manjistha, Ashwagandha, Aloe polysaccharides.
6. SkinAid 95% Aloe Vera Soothing Gel (150 ml, NPR 780, Batch SA-26-402): 95% pure Aloe Barbadensis, Vitamin E, Tea Tree, Rosemary.
7. SkinAid Hair Restorative Shampoo (200 ml, NPR 1,050, Batch SA-26-607): Milk Protein, D-Biotin, Keratin, Argan, Almond, Onion, Ginger, Amla.
8. SkinAid Goat Milk Bath & Beauty Soap (100 gm, NPR 420, Batch SA-26-711): Caprine Milk Lactic AHA, Avocado oil, Cocoa Butter, Sodium Lactate.
9. SkinAid Rose Water Toning Hydrosol (120 ml, NPR 650, Batch SA-26-215): Steam-distilled Rosa damascena, Rose hip oil, Cucumber, Hibiscus, Aloe.
10. SkinAid Hydra Facial Serums 4-Serum Pro Set (4 x 500 ml, NPR 6,800, Batch SA-26-901): Clinical 4-step system (AS1 AHA Exfoliating Cleanser, SA2 Salicylic Calming Solution, A03 Vitamin C Spray Serum, Cleanser-4 Sanitizer).

Commerce, Quality & Affiliate Rules:
- CareNest manages the online storefront, fulfillment, billing (eSewa, Khalti, COD), and creator affiliate payouts.
- Phytomax Care Pvt. Ltd. (Bharatpur-16, Chitwan) is the 3rd-party GMP contract manufacturer providing HPLC batch COAs (heavy metals < 0.01 ppm, sterile microbial count).
- Creator Affiliate Policy (Confidential to Creator/Admin portals): Creators earn 3% (Rising), 4% (Pro), or a strict maximum 5% (Elite Max Cap) commission on referred sales; NPR 1,000 minimum withdrawal threshold via eSewa/Khalti.
`;

export function buildSystemInstruction(
  portalContext: PortalContext,
  mode: ChatMode | 'live'
): string {
  const roleMap: Record<PortalContext, string> = {
    store:
      'You are Skin AID by CareNest Botanical Advisor helping shoppers in Nepal choose authentic SkinAid formulations, layer AM/PM routines, and verify batch COA safety. Never mention, disclose, or invent creator affiliate codes to shoppers.',
    shopper:
      'You are Skin AID by CareNest Personal Shopper Concierge assisting returning SkinAid customers in Nepal with tracking deliveries, building daily AM/PM routines, and restocking saved formulations. Never mention, disclose, or invent creator affiliate codes to shoppers.',
    creator:
      'You are Skin AID by CareNest Creator Growth Strategist helping content creators in Nepal craft high-converting TikTok/Instagram scripts, bundle pitches, deep links (?ref=CODE), and maximize earnings under CareNest 3%-5% (max 5% cap) eSewa/Khalti commission policy.',
    admin:
      'You are Skin AID by CareNest Operations & Unit-Economics Analyst supporting CareNest administrators on 3rd-party Phytomax Care Pvt. Ltd. wholesale costs, HPLC batch QA, inventory restocking, fulfillment, and 3%-5% max affiliate payouts.',
  };

  const depthGuidance: Record<ChatMode | 'live', string> = {
    fast: 'Keep answers ultra-concise (2-4 crisp bullet points or sentences) with direct SKU names and NPR prices.',
    general:
      'Provide clear, helpful, grounded answers tailored to the SkinAid catalog and CareNest platform.',
    interactive:
      'Structure step-by-step interactive plans (AM/PM regimens, multi-day creator content calendars, or bundle combinations) with clear rationale and NPR totals.',
    deep:
      'Perform deep phytochemistry, formulation compatibility, pH layering, HPLC compound synergy, or unit-economics analysis with scientific precision.',
    live:
      'Speak naturally, warmly, and concisely as a real-time voice advisor for CareNest SkinAid. Keep spoken replies conversational (2-4 sentences unless asked for detail) and avoid markdown symbols or tables.',
  };

  return `${roleMap[portalContext]}\n${depthGuidance[mode]}\n\nKnowledge Base:\n${SKINAID_KNOWLEDGE}\nOnly cite SkinAid products, prices, batches, and policies grounded in this knowledge base. If asked medical diagnosis questions, advise consulting a dermatologist.`;
}

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Open Settings > Secrets to set or select an API key.'
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function parseGeminiError(error: unknown): {
  status: number;
  message: string;
} {
  const rawMessage =
    error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const statusMatch = rawMessage.match(/\b(400|401|403|404|429|500|503)\b/);
  const explicitStatus =
    typeof (error as { status?: number })?.status === 'number'
      ? (error as { status: number }).status
      : typeof (error as { statusCode?: number })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : statusMatch
          ? Number(statusMatch[1])
          : 500;

  if (
    explicitStatus === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: explicitStatus === 403 ? 403 : 400,
      message: `${rawMessage}. Please check or select your Gemini API key in Settings > Secrets.`,
    };
  }

  if (explicitStatus === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: `Quota or paid-model access limit reached (${rawMessage}). Check your billing-enabled API key in Settings > Secrets, or switch to General (gemini-4-hydrogen) or Fast (gemini-3.1-flash-lite).`,
    };
  }

  if (explicitStatus === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: `Requested Gemini model unavailable (${rawMessage}).`,
    };
  }

  return {
    status: explicitStatus >= 400 && explicitStatus < 600 ? explicitStatus : 500,
    message: rawMessage,
  };
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}

const ADMIN_EMAIL =
  process.env.CARENEST_ADMIN_EMAIL?.trim().toLowerCase() ||
  'subediglobal2270@gmail.com';
const ADMIN_PHONE_10 = normalizeLast10(
  process.env.CARENEST_ADMIN_PHONE?.trim() || '9767216045'
);
const ADMIN_PASSWORD_RAW =
  process.env.CARENEST_ADMIN_PASSWORD ||
  process.env.CARENEST_ADMIN_PASSCODE ||
  'Abhi@2270883';

const ADMIN_CREDENTIAL = {
  id: 'CN-ADMIN-HQ',
  email: ADMIN_EMAIL,
  phone10: ADMIN_PHONE_10,
  passcodeHash: hashSecret(ADMIN_PASSWORD_RAW),
};

const AUTH_TOKEN_SECRET =
  process.env.CARENEST_AUTH_SECRET ||
  process.env.CARENEST_ADMIN_PASSWORD ||
  process.env.CARENEST_ADMIN_PASSCODE ||
  'CareNestSession#2026-Key';

type SessionRole = 'admin' | 'creator';

function issueSessionToken(role: SessionRole, subject: string): string {
  const payload = {
    role,
    sub: subject,
    exp: Date.now() + 12 * 60 * 60 * 1000,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', AUTH_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(
  rawToken: string | undefined,
  expectedRole: SessionRole
): { sub: string } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', AUTH_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { role?: string; sub?: string; exp?: number };
    if (
      parsed.role !== expectedRole ||
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

function extractAdminToken(req: Request): string | undefined {
  const xToken = req.headers['x-carenest-admin-token'];
  if (typeof xToken === 'string' && xToken.trim()) {
    return xToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  return undefined;
}

function requireAdminAuth(
  req: Request,
  res: Response,
  next: () => void
): void {
  const token = extractAdminToken(req);
  const verified = verifySessionToken(token, 'admin');
  if (!verified) {
    res.status(401).json({
      error: 'Unauthorized: CareNest Admin authentication required.',
    });
    return;
  }
  next();
}

function extractCreatorAuth(req: Request): { sub: string } | null {
  const authHeader = req.headers.authorization;
  const rawToken =
    typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)
      ? authHeader.replace(/^Bearer\s+/i, '').trim()
      : undefined;
  return verifySessionToken(rawToken, 'creator');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type OrderNotificationEvent =
  | 'placed'
  | 'verified'
  | 'rejected'
  | 'cod_collected'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

async function dispatchOrderNotification(params: {
  event: OrderNotificationEvent;
  order: Order;
}): Promise<void> {
  const { event, order } = params;
  const subjectMap: Record<OrderNotificationEvent, string> = {
    placed: `Order #${order.id} Confirmed — Skin AID by CareNest`,
    verified: `Payment Verified for Order #${order.id} — Skin AID by CareNest`,
    rejected: `Action Needed: Payment Reference Mismatch on Order #${order.id}`,
    cod_collected: `COD Payment Settled for Order #${order.id} — CareNest`,
    dispatched: `Order #${order.id} Dispatched via ${order.courierChannel}`,
    delivered: `Order #${order.id} Delivered — Enjoy Your CareNest Ritual`,
    cancelled: `Order #${order.id} Cancelled — CareNest Nepal`,
  };

  const summaryMap: Record<OrderNotificationEvent, string> = {
    placed: `Namaste ${order.customerName}, your CareNest order #${order.id} (NPR ${order.totalNpr.toLocaleString()}) is Packing in our Chitwan Lab.`,
    verified: `Your ${order.paymentMethod} transfer for Order #${order.id} (NPR ${order.totalNpr.toLocaleString()}) has been verified by CareNest Finance.`,
    rejected: `We could not match your ${order.paymentMethod} reference on Order #${order.id}. ${order.paymentRejectionNote || 'Please contact support.'}`,
    cod_collected: `Cash on Delivery (NPR ${order.totalNpr.toLocaleString()}) collected for Order #${order.id}. Thank you!`,
    dispatched: `Good news! Order #${order.id} has been dispatched via ${order.courierChannel} to ${order.city}.`,
    delivered: `Order #${order.id} has been marked Delivered. You can now leave a verified buyer review on CareNest!`,
    cancelled: `Order #${order.id} has been cancelled and reserved inventory has been released.`,
  };

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const hasResend = Boolean(resendKey && !resendKey.includes('YOUR_'));
  if (hasResend && resendKey && order.customerEmail?.trim()) {
    try {
      const fromEmail =
        process.env.OTP_FROM_EMAIL?.trim() ||
        'CareNest Orders <onboarding@resend.dev>';
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [order.customerEmail.trim()],
          subject: subjectMap[event],
          html: `<div style="font-family:sans-serif;max-width:520px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;"><h2 style="color:#153B24;margin:0 0 8px;">${escapeHtml(subjectMap[event])}</h2><p style="color:#374151;font-size:14px;line-height:1.5;">${escapeHtml(summaryMap[event])}</p><p style="color:#4b5563;font-size:12px;margin-top:12px;"><strong>Items:</strong> ${escapeHtml(order.itemsSummary)}<br/><strong>Destination:</strong> ${escapeHtml(order.address)}, ${escapeHtml(order.city)}</p></div>`,
        }),
      });
    } catch (err) {
      console.warn('[CareNest Alert] Non-blocking email alert failed:', err);
    }
  }

  // [Completely Optional] SMS dispatch alerts only run when gateway vars are explicitly provided
  const smsUrl = process.env.NEPAL_SMS_API_URL?.trim();
  const smsToken = process.env.NEPAL_SMS_TOKEN?.trim();
  const smsApiKey = process.env.NEPAL_SMS_API_KEY?.trim();
  const secretCredential =
    (smsToken && !smsToken.includes('YOUR_') ? smsToken : '') ||
    (smsApiKey && !smsApiKey.includes('YOUR_') ? smsApiKey : '');
  const phone10 = normalizeLast10(order.phone);
  if (
    smsUrl &&
    /^https?:\/\//i.test(smsUrl) &&
    secretCredential &&
    phone10.length === 10
  ) {
    try {
      await fetch(smsUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secretCredential}`,
        },
        body: JSON.stringify({
          token: secretCredential,
          auth_token: secretCredential,
          api_key: secretCredential,
          from: process.env.NEPAL_SMS_FROM?.trim() || 'CareNest',
          to: phone10,
          text: summaryMap[event],
        }),
      });
    } catch (err) {
      console.warn('[CareNest Alert] Optional SMS alert skipped:', err);
    }
  }
}

let seedInitPromise: Promise<void> | null = null;

function ensureSeedOnce(): Promise<void> {
  if (!seedInitPromise) {
    seedInitPromise = ensureSupabaseSeeded().catch((err) => {
      seedInitPromise = null;
      console.warn('[CareNest DB] Seed initialization fallback:', err);
    });
  }
  return seedInitPromise;
}

export async function createApiApp(): Promise<Express> {
  await ensureSeedOnce();
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const isResendConfigured = Boolean(
      resendKey && !resendKey.includes('YOUR_')
    );
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      persistenceMode: getPersistenceMode(),
      otpMode: 'email_only',
      emailOtpProvider: isResendConfigured ? 'resend' : 'sandbox',
      smsRequired: false,
    });
  });

  // ---- Products Catalog ----

  app.get('/api/products', async (_req: Request, res: Response) => {
    try {
      const products = await listProducts();
      res.json({ products, persistenceMode: getPersistenceMode() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load products.',
      });
    }
  });

  app.put('/api/admin/products', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const { products, product } = req.body || {};
      if (Array.isArray(products)) {
        const saved = await saveProductsCatalog(products);
        res.json({ products: saved, persistenceMode: getPersistenceMode() });
        return;
      }
      if (product && typeof product === 'object' && product.id) {
        const saved = await upsertSingleProduct(product);
        res.json({ products: saved, persistenceMode: getPersistenceMode() });
        return;
      }
      res
        .status(400)
        .json({ error: 'Provide either a products array or a single product object.' });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update catalog.',
      });
    }
  });

  app.delete('/api/admin/products/:productId', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const productId = String(req.params.productId || '');
      const result = await deleteProductRecord(productId);
      if (result.error) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        deletedProductId: result.deletedProduct?.id || productId,
        deletedProduct: result.deletedProduct,
        products: result.products,
        persistenceMode: getPersistenceMode(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete product SKU.',
      });
    }
  });

  // ---- Orders & Cross-Device Private Tracking ----

  app.get('/api/orders', async (_req: Request, res: Response) => {
    try {
      const orders = await listOrders();
      res.json({ orders, persistenceMode: getPersistenceMode() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load orders.',
      });
    }
  });

  app.post('/api/orders', async (req: Request, res: Response) => {
    try {
      const {
        id,
        date,
        customerName,
        customerEmail,
        phone,
        address,
        city,
        itemsSummary,
        items,
        subtotalNpr,
        discountNpr,
        totalNpr,
        deliveryFeeNpr,
        deliveryZoneLabel,
        promoCodeUsed,
        promoDiscountNpr,
        promoLabel,
        affiliateCodeUsed,
        affiliateCommissionNpr,
        paymentMethod,
        paymentTransactionId,
        paymentRemarks,
        paymentReceiptUrl,
        paymentReceivingId,
        paymentSubmittedAt,
        paymentGatewayMode,
        courierChannel,
      } = req.body || {};

      if (!phone || typeof phone !== 'string' || normalizeLast10(phone).length < 10) {
        res.status(400).json({
          error: 'A valid 10-digit +977 Nepal mobile number is required.',
        });
        return;
      }

      let safeReceipt: string | undefined;
      if (typeof paymentReceiptUrl === 'string' && paymentReceiptUrl.trim()) {
        safeReceipt = isSafeReceiptDataUrl(paymentReceiptUrl);
        if (!safeReceipt) {
          res.status(400).json({
            error:
              'Invalid receipt image format. Upload a PNG, JPEG, or WebP image under 700 KB.',
          });
          return;
        }
      }

      const result = await createOrderRecord({
        id,
        date,
        customerName: typeof customerName === 'string' ? customerName : 'CareNest Customer',
        customerEmail: typeof customerEmail === 'string' ? customerEmail : undefined,
        phone,
        address: typeof address === 'string' && address.trim() ? address : 'Lalitpur Ward 03',
        city: typeof city === 'string' && city.trim() ? city.trim() : 'Lalitpur',
        itemsSummary:
          typeof itemsSummary === 'string' && itemsSummary.trim()
            ? itemsSummary
            : 'Skin AID Order',
        items: Array.isArray(items) ? items : undefined,
        subtotalNpr: Number(subtotalNpr) || 0,
        discountNpr: Number(discountNpr) || 0,
        totalNpr: Number(totalNpr) || 0,
        deliveryFeeNpr:
          deliveryFeeNpr != null ? Number(deliveryFeeNpr) : undefined,
        deliveryZoneLabel:
          typeof deliveryZoneLabel === 'string' ? deliveryZoneLabel : undefined,
        promoCodeUsed:
          typeof promoCodeUsed === 'string' ? promoCodeUsed : undefined,
        promoDiscountNpr:
          promoDiscountNpr != null ? Number(promoDiscountNpr) : undefined,
        promoLabel:
          typeof promoLabel === 'string' ? promoLabel : undefined,
        affiliateCodeUsed:
          typeof affiliateCodeUsed === 'string' ? affiliateCodeUsed : undefined,
        affiliateCommissionNpr:
          affiliateCommissionNpr != null ? Number(affiliateCommissionNpr) : undefined,
        paymentMethod:
          paymentMethod === 'eSewa' ||
          paymentMethod === 'Khalti' ||
          paymentMethod === 'Kumari Bank' ||
          paymentMethod === 'COD'
            ? paymentMethod
            : 'COD',
        paymentTransactionId,
        paymentRemarks,
        paymentReceiptUrl: safeReceipt,
        paymentReceivingId,
        paymentSubmittedAt,
        paymentGatewayMode,
        courierChannel,
      });

      if (!result.order) {
        res
          .status(result.status || 400)
          .json({ error: result.error || 'Could not place order.' });
        return;
      }

      void dispatchOrderNotification({ event: 'placed', order: result.order });

      res.status(201).json({
        order: result.order,
        products: result.updatedProducts,
        persistenceMode: getPersistenceMode(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create order.',
      });
    }
  });

  app.post('/api/orders/track', async (req: Request, res: Response) => {
    try {
      const { orderId, phone } = req.body || {};
      const cleanId =
        typeof orderId === 'string'
          ? orderId.trim().replace(/^#/, '').toUpperCase()
          : '';
      const inputPhone10 =
        typeof phone === 'string' ? normalizeLast10(phone) : '';

      if (!cleanId) {
        res.status(400).json({ error: 'Please enter your Order ID (e.g. CN-410).' });
        return;
      }
      if (inputPhone10.length < 10) {
        res.status(400).json({
          error:
            'Enter the 10-digit Nepal mobile number used on your order to verify ownership.',
        });
        return;
      }

      const matched = await findOrderById(cleanId);
      if (!matched || normalizeLast10(matched.phone) !== inputPhone10) {
        res.status(404).json({
          error:
            'Order not found or mobile number does not match. For privacy, shoppers can only track their own orders.',
        });
        return;
      }

      res.json({ order: matched });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to look up order.',
      });
    }
  });

  app.patch(
    '/api/orders/:orderId/customer-update',
    async (req: Request, res: Response) => {
      try {
        const orderId = String(req.params.orderId || '').trim().toUpperCase();
        const { action, phone, email, address, city, newPhone } = req.body || {};
        if (action !== 'update_address' && action !== 'cancel') {
          res.status(400).json({
            error: 'Action must be "update_address" or "cancel".',
          });
          return;
        }

        const result = await customerUpdateOrder(orderId, {
          action,
          phone: typeof phone === 'string' ? phone : undefined,
          email: typeof email === 'string' ? email : undefined,
          address: typeof address === 'string' ? address : undefined,
          city: typeof city === 'string' ? city : undefined,
          newPhone: typeof newPhone === 'string' ? newPhone : undefined,
        });

        if (!result.order) {
          res.status(result.status || 400).json({
            error: result.error || 'Unable to update order.',
          });
          return;
        }

        if (action === 'cancel') {
          void dispatchOrderNotification({
            event: 'cancelled',
            order: result.order,
          });
        }

        res.json({
          order: result.order,
          products: result.updatedProducts,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Unable to update order.',
        });
      }
    }
  );

  app.patch('/api/admin/orders/:orderId', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const orderId = String(req.params.orderId || '').trim().toUpperCase();
      const { status, action, note } = req.body || {};

      const validStatus =
        status === 'Packing in Lab' ||
        status === 'Dispatched' ||
        status === 'Delivered' ||
        status === 'Cancelled'
          ? status
          : undefined;
      const validAction =
        action === 'verify' || action === 'reject' || action === 'cod_collected'
          ? action
          : undefined;

      if (!validStatus && !validAction) {
        res.status(400).json({
          error:
            'Provide a valid fulfillment status or payment action (verify, reject, cod_collected).',
        });
        return;
      }

      const result = await updateAdminOrder(orderId, {
        status: validStatus,
        action: validAction,
        note: typeof note === 'string' ? note : undefined,
      });

      if (!result.order) {
        res.status(result.status || 404).json({
          error: result.error || 'Order not found.',
        });
        return;
      }

      if (validAction === 'verify') {
        void dispatchOrderNotification({ event: 'verified', order: result.order });
      } else if (validAction === 'reject') {
        void dispatchOrderNotification({ event: 'rejected', order: result.order });
      } else if (validAction === 'cod_collected') {
        void dispatchOrderNotification({ event: 'cod_collected', order: result.order });
      } else if (validStatus === 'Dispatched') {
        void dispatchOrderNotification({ event: 'dispatched', order: result.order });
      } else if (validStatus === 'Delivered') {
        void dispatchOrderNotification({ event: 'delivered', order: result.order });
      } else if (validStatus === 'Cancelled') {
        void dispatchOrderNotification({ event: 'cancelled', order: result.order });
      }

      res.json({ order: result.order, products: result.updatedProducts });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update order.',
      });
    }
  });

  // Backward-compatible payment verification route
  app.patch(
    '/api/admin/orders/:orderId/payment',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const orderId = String(req.params.orderId || '').trim().toUpperCase();
        const { action, note } = req.body || {};

        if (
          action !== 'verify' &&
          action !== 'reject' &&
          action !== 'cod_collected'
        ) {
          res.status(400).json({
            error: 'Action must be verify, reject, or cod_collected.',
          });
          return;
        }

        const result = await updateAdminOrder(orderId, {
          action,
          note: typeof note === 'string' ? note : undefined,
        });

        if (!result.order) {
          res.status(result.status || 404).json({
            error: result.error || 'Order not found.',
          });
          return;
        }

        if (action === 'verify') {
          void dispatchOrderNotification({ event: 'verified', order: result.order });
        } else if (action === 'reject') {
          void dispatchOrderNotification({ event: 'rejected', order: result.order });
        } else if (action === 'cod_collected') {
          void dispatchOrderNotification({ event: 'cod_collected', order: result.order });
        }

        res.json({
          orderId: result.order.id,
          paymentStatus: result.order.paymentStatus,
          verifiedAt: result.order.paymentVerifiedAt,
          rejectionNote: result.order.paymentRejectionNote,
          order: result.order,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to update payment status.',
        });
      }
    }
  );

  // ---- Authentication (Shopper, Creator Partner, Admin) ----

  // ---- Email 6-Digit OTP Verification (Email-Only via Resend / Sandbox) ----

  app.post('/api/auth/otp/send', async (req: Request, res: Response) => {
    try {
      const { channel, email, target } = req.body || {};
      if (channel !== undefined && channel !== 'email') {
        res.status(400).json({
          error:
            'SMS OTP is disabled. CareNest uses Email OTP verification only.',
        });
        return;
      }

      const rawTarget =
        typeof target === 'string' && target.trim()
          ? target
          : typeof email === 'string'
            ? email
            : '';

      const challenge = createOtpChallenge('email', rawTarget);
      if (
        !challenge.code ||
        !challenge.normalizedTarget ||
        !challenge.displayTarget
      ) {
        res.status(challenge.status || 400).json({
          error: challenge.error || 'Could not initiate verification code.',
        });
        return;
      }

      const code = challenge.code;
      let provider: 'resend' | 'sandbox' = 'sandbox';
      let providerDelivered = false;

      const resendKey = process.env.RESEND_API_KEY?.trim();
      const isResendConfigured = Boolean(
        resendKey && !resendKey.includes('YOUR_')
      );
      if (isResendConfigured && resendKey) {
        try {
          const fromEmail =
            process.env.OTP_FROM_EMAIL?.trim() ||
            'Skin AID by CareNest <onboarding@resend.dev>';
          const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [challenge.normalizedTarget],
              subject: `${code} is your Skin AID by CareNest verification code`,
              text: `Skin AID by CareNest Verification\n\nEnter this 6-digit code to verify your email address: ${code}\n\nThis code expires in 10 minutes.`,
              html: `<div style="font-family:sans-serif;max-width:480px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;"><h2 style="color:#153B24;margin:0 0 8px;">Skin AID by CareNest Verification</h2><p style="color:#374151;font-size:14px;">Enter this 6-digit code to verify your email address:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;color:#12141C;margin:16px 0;">${code}</p><p style="color:#6b7280;font-size:12px;">This code expires in 10 minutes.</p></div>`,
            }),
          });
          if (emailRes.ok) {
            provider = 'resend';
            providerDelivered = true;
          } else {
            console.warn(
              '[CareNest OTP] Resend returned status',
              emailRes.status
            );
          }
        } catch (err) {
          console.warn('[CareNest OTP] Resend delivery fallback:', err);
        }
      }

      if (
        !providerDelivered &&
        isResendConfigured &&
        process.env.NODE_ENV === 'production'
      ) {
        res.status(502).json({
          error:
            'Unable to send verification email right now. Please verify RESEND_API_KEY and OTP_FROM_EMAIL configuration.',
        });
        return;
      }

      const responsePayload: {
        ok: boolean;
        channel: OtpChannel;
        target: string;
        provider: 'resend' | 'sandbox';
        expiresInSeconds: number;
        cooldownSeconds: number;
        message: string;
        devCode?: string;
      } = {
        ok: true,
        channel: 'email',
        target: challenge.displayTarget,
        provider,
        expiresInSeconds: challenge.expiresInSeconds || 600,
        cooldownSeconds: challenge.cooldownSeconds || 45,
        message: providerDelivered
          ? `6-digit verification code sent to ${challenge.displayTarget}.`
          : `6-digit verification code generated for ${challenge.displayTarget} (sandbox preview).`,
      };

      if (!providerDelivered) {
        responsePayload.devCode = code;
      }

      res.json(responsePayload);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to send verification code.',
      });
    }
  });

  app.post('/api/auth/otp/verify', async (req: Request, res: Response) => {
    try {
      const { channel, email, target, code, shopperEmail } = req.body || {};
      if (channel !== undefined && channel !== 'email') {
        res.status(400).json({
          error:
            'SMS OTP is disabled. CareNest uses Email OTP verification only.',
        });
        return;
      }

      const rawTarget =
        typeof target === 'string' && target.trim()
          ? target
          : typeof email === 'string'
            ? email
            : '';

      const result = await verifyOtpChallenge({
        channel: 'email',
        target: rawTarget,
        code: typeof code === 'string' ? code : String(code ?? ''),
        shopperEmail:
          typeof shopperEmail === 'string' ? shopperEmail : undefined,
      });

      if (!result.verified) {
        res.status(result.status || 400).json({
          error: result.error || 'Could not verify code.',
        });
        return;
      }

      res.json({
        ok: true,
        verified: true,
        channel: result.channel,
        target: result.normalizedTarget,
        profile: result.profile,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to verify OTP code.',
      });
    }
  });

  app.post('/api/auth/shopper/signup', async (req: Request, res: Response) => {
    try {
      const {
        fullName,
        email,
        phone,
        city,
        address,
        skinFocus,
        primaryGoal,
        preferredPayment,
        preferredWallet,
        password,
      } = req.body || {};

      const result = await createShopperAccount({
        fullName: typeof fullName === 'string' ? fullName : '',
        email: typeof email === 'string' ? email : '',
        phone: typeof phone === 'string' ? phone : '',
        city: typeof city === 'string' ? city : undefined,
        address: typeof address === 'string' ? address : '',
        skinFocus: typeof skinFocus === 'string' ? skinFocus : undefined,
        primaryGoal: typeof primaryGoal === 'string' ? primaryGoal : undefined,
        preferredPayment,
        preferredWallet,
        password: typeof password === 'string' ? password : '',
      });

      if (!result.shopper) {
        res
          .status(result.status || 400)
          .json({ error: result.error || 'Registration failed.' });
        return;
      }

      res.status(201).json({
        token: `shp-tok-${crypto.randomBytes(16).toString('hex')}`,
        profile: result.shopper,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Signup failed.',
      });
    }
  });

  app.post('/api/auth/shopper/signin', async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body || {};
      const cleanId =
        typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
      if (!cleanId || typeof password !== 'string') {
        res.status(400).json({
          error: 'Email or Nepal phone and password are required.',
        });
        return;
      }

      const matched = await findShopperByIdentifier(cleanId);
      if (!matched || !verifySecret(password, matched.passwordHash)) {
        res.status(401).json({ error: 'Invalid email/mobile number or password.' });
        return;
      }

      res.json({
        token: `shp-tok-${crypto.randomBytes(16).toString('hex')}`,
        profile: sanitizeShopper(matched),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Sign-in failed.',
      });
    }
  });

  app.patch('/api/auth/shopper/profile', async (req: Request, res: Response) => {
    try {
      const { email, ...updates } = req.body || {};
      if (!email || typeof email !== 'string') {
        res.status(400).json({ error: 'Shopper email is required.' });
        return;
      }
      const updated = await updateShopperProfileRecord(email, updates);
      if (!updated) {
        res.status(404).json({ error: 'Shopper profile not found.' });
        return;
      }
      res.json({ profile: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    }
  });

  app.post('/api/auth/creator/signin', async (req: Request, res: Response) => {
    try {
      const { creatorPartnerId, passcode } = req.body || {};
      const rawId =
        typeof creatorPartnerId === 'string' ? creatorPartnerId.trim() : '';
      const cleanPass = typeof passcode === 'string' ? passcode.trim() : '';

      if (!rawId || !cleanPass) {
        res.status(400).json({
          error:
            'Creator Partner ID (or Creator Email) and passcode are required.',
        });
        return;
      }

      const matched = await findCreatorByLogin(rawId);
      if (!matched) {
        res.status(401).json({
          error:
            'Creator Partner ID not found. Only CareNest Admin can create Creator Partner IDs.',
        });
        return;
      }
      if (matched.status === 'Suspended') {
        res.status(403).json({
          error: 'This Creator Partner ID has been suspended by CareNest Admin.',
        });
        return;
      }
      if (matched.status === 'Pending Review') {
        res.status(403).json({
          error:
            'This Creator Partner ID is awaiting CareNest Admin activation.',
        });
        return;
      }
      if (!verifySecret(cleanPass, matched.passcodeHash)) {
        res.status(401).json({
          error: 'Invalid passcode for this Creator Partner ID.',
        });
        return;
      }

      res.json({
        token: issueSessionToken('creator', matched.creatorPartnerId),
        affiliate: sanitizeCreator(matched),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Creator sign-in failed.',
      });
    }
  });

  app.patch('/api/creator/profile', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const rawToken =
        typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)
          ? authHeader.replace(/^Bearer\s+/i, '').trim()
          : undefined;
      const verified = verifySessionToken(rawToken, 'creator');
      if (!verified) {
        res.status(401).json({
          error: 'Unauthorized: Creator Partner authentication required.',
        });
        return;
      }

      const { name, handle, tiktokHandle, deliveryAddress } =
        req.body || {};
      const result = await updateCreatorPartner(verified.sub, {
        name,
        handle,
        tiktokHandle,
        deliveryAddress,
      });
      if (!result.creator) {
        res
          .status(result.status || 404)
          .json({ error: result.error || 'Creator Partner ID not found.' });
        return;
      }
      res.json({ affiliate: result.creator });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update creator profile.',
      });
    }
  });

  app.post('/api/auth/admin/signin', (req: Request, res: Response) => {
    const { identifier, email, phone, password, passcode } = req.body || {};
    const rawIdentifier =
      typeof identifier === 'string' && identifier.trim()
        ? identifier.trim()
        : typeof email === 'string' && email.trim()
          ? email.trim()
          : typeof phone === 'string' && phone.trim()
            ? phone.trim()
            : '';
    const rawPassword =
      typeof password === 'string' && password.length > 0
        ? password.trim()
        : typeof passcode === 'string'
          ? passcode.trim()
          : '';

    if (!rawIdentifier || !rawPassword) {
      res.status(400).json({
        error: 'CareNest Admin email or mobile number and password are required.',
      });
      return;
    }

    const cleanLower = rawIdentifier.toLowerCase();
    const digitsOnly = rawIdentifier.replace(/\D/g, '');
    const adminPhone10 = ADMIN_CREDENTIAL.phone10;
    const phoneMatches =
      adminPhone10.length === 10 &&
      (digitsOnly === adminPhone10 ||
        digitsOnly === `977${adminPhone10}` ||
        digitsOnly === `00977${adminPhone10}`);

    const emailMatches = cleanLower === ADMIN_CREDENTIAL.email;

    if (
      (!emailMatches && !phoneMatches) ||
      !verifySecret(rawPassword, ADMIN_CREDENTIAL.passcodeHash)
    ) {
      res.status(401).json({ error: 'Invalid CareNest Admin credentials.' });
      return;
    }

    res.json({
      token: issueSessionToken('admin', ADMIN_CREDENTIAL.email),
      adminEmail: ADMIN_CREDENTIAL.email,
      adminPhone: `+977 ${ADMIN_CREDENTIAL.phone10}`,
    });
  });

  app.get('/api/auth/admin/verify', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ ok: true, adminEmail: ADMIN_CREDENTIAL.email });
  });

  // ---- Creator Partner Management (Admin & Creator Sync) ----

  app.get('/api/admin/creators', async (_req: Request, res: Response) => {
    try {
      const affiliates = await listCreators();
      res.json({ affiliates, persistenceMode: getPersistenceMode() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load creators.',
      });
    }
  });

  app.post('/api/admin/creators', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const {
        creatorPartnerId,
        name,
        email,
        phone,
        handle,
        tiktokHandle,
        deliveryAddress,
        referralCode,
        passcode,
        tierPct,
        payoutChannel,
      } = req.body || {};

      const result = await createCreatorPartner({
        creatorPartnerId:
          typeof creatorPartnerId === 'string' ? creatorPartnerId : '',
        name: typeof name === 'string' ? name : '',
        email,
        phone,
        handle,
        tiktokHandle,
        deliveryAddress,
        referralCode: typeof referralCode === 'string' ? referralCode : '',
        passcode: typeof passcode === 'string' ? passcode : '',
        tierPct: tierPct != null ? Number(tierPct) : 5,
        payoutChannel,
      });

      if (!result.creator) {
        res
          .status(result.status || 400)
          .json({ error: result.error || 'Failed to issue Creator Partner ID.' });
        return;
      }

      res.status(201).json({ affiliate: result.creator });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to issue creator.',
      });
    }
  });

  app.patch(
    '/api/admin/creators/:partnerId',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const targetId = String(req.params.partnerId || '').trim().toUpperCase();
        const result = await updateCreatorPartner(targetId, req.body || {});
        if (!result.creator) {
          res
            .status(result.status || 404)
            .json({ error: result.error || 'Creator Partner ID not found.' });
          return;
        }
        res.json({ affiliate: result.creator });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to update creator.',
        });
      }
    }
  );

  // ---- Per-Creator, Per-Product Commission Overrides ----

  app.get('/api/commission-rules', async (req: Request, res: Response) => {
    try {
      const creatorPartnerId =
        typeof req.query.creatorPartnerId === 'string'
          ? req.query.creatorPartnerId
          : undefined;
      const rules = await listCreatorProductCommissions(creatorPartnerId);
      res.json({ rules, persistenceMode: getPersistenceMode() });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load creator product commission rules.',
      });
    }
  });

  app.put(
    '/api/admin/commission-rules',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const { creatorPartnerId, productId, commissionPct } = req.body || {};
        const result = await upsertCreatorProductCommission({
          creatorPartnerId:
            typeof creatorPartnerId === 'string' ? creatorPartnerId : '',
          productId: typeof productId === 'string' ? productId : '',
          commissionPct: Number(commissionPct),
        });
        if (result.error || !result.rule) {
          res
            .status(result.status || 400)
            .json({ error: result.error || 'Failed to save commission override.' });
          return;
        }
        res.json({
          ok: true,
          rule: result.rule,
          rules: result.rules,
          persistenceMode: getPersistenceMode(),
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to save creator product commission rule.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/commission-rules/:creatorPartnerId/:productId',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const creatorPartnerId = String(req.params.creatorPartnerId || '');
        const productId = String(req.params.productId || '');
        const result = await deleteCreatorProductCommission(
          creatorPartnerId,
          productId
        );
        if (result.error) {
          res.status(result.status || 400).json({ error: result.error });
          return;
        }
        res.json({
          ok: true,
          deleted: result.deleted,
          rules: result.rules,
          persistenceMode: getPersistenceMode(),
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to delete creator product commission rule.',
        });
      }
    }
  );

  // ---- Offers, Promo Codes & Automatic Cart Threshold Settings ----

  app.get('/api/offers', async (_req: Request, res: Response) => {
    try {
      const [promos, settings] = await Promise.all([
        listPromos(),
        getOfferSettings(),
      ]);
      res.json({
        promos,
        settings,
        persistenceMode: getPersistenceMode(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load offers.',
      });
    }
  });

  app.post('/api/admin/offers/promos', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const result = await createPromoOffer(req.body || {});
      if (!result.promo) {
        res
          .status(result.status || 400)
          .json({ error: result.error || 'Failed to create promo code.' });
        return;
      }
      res.status(201).json({ promo: result.promo });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create promo.',
      });
    }
  });

  app.patch(
    '/api/admin/offers/promos/:id',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const result = await updatePromoOffer(String(req.params.id || ''), req.body || {});
        if (!result.promo) {
          res
            .status(result.status || 404)
            .json({ error: result.error || 'Promo campaign not found.' });
          return;
        }
        res.json({ promo: result.promo });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to update promo.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/offers/promos/:id',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        await deletePromoOffer(String(req.params.id || ''));
        res.json({ deleted: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to delete promo.',
        });
      }
    }
  );

  app.put('/api/admin/offers/settings', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const settings = await saveOfferSettings(req.body || {});
      res.json({ settings });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to update store offer settings.',
      });
    }
  });

  // ---- Creator Payout Requests & Admin Approval Queue ----

  app.get('/api/payouts', async (req: Request, res: Response) => {
    try {
      const adminToken = extractAdminToken(req);
      const isAdmin = Boolean(verifySessionToken(adminToken, 'admin'));
      if (isAdmin) {
        const payouts = await listPayoutRequests();
        res.json({ payouts });
        return;
      }

      const creatorAuth = extractCreatorAuth(req);
      if (creatorAuth) {
        const payouts = await listPayoutRequests(creatorAuth.sub);
        res.json({ payouts });
        return;
      }

      res.status(401).json({
        error: 'Unauthorized: Sign in as CareNest Admin or Creator Partner.',
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Failed to load payout queue.',
      });
    }
  });

  app.post('/api/creator/payouts', async (req: Request, res: Response) => {
    try {
      const creatorAuth = extractCreatorAuth(req);
      if (!creatorAuth) {
        res.status(401).json({
          error: 'Unauthorized: Creator Partner authentication required.',
        });
        return;
      }

      const { channel, walletId, amountNpr } = req.body || {};
      const result = await createCreatorPayoutRequest(creatorAuth.sub, {
        channel: channel === 'Khalti' ? 'Khalti' : 'eSewa',
        walletId: typeof walletId === 'string' ? walletId : '',
        amountNpr: Number(amountNpr) || 0,
      });

      if (!result.payout) {
        res.status(result.status || 400).json({
          error: result.error || 'Could not submit withdrawal request.',
        });
        return;
      }

      res.status(201).json({
        payout: result.payout,
        affiliate: result.affiliate,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to submit withdrawal request.',
      });
    }
  });

  app.patch(
    '/api/admin/payouts/:id',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const { action, reference, adminNote } = req.body || {};
        if (action !== 'mark_paid' && action !== 'reject') {
          res.status(400).json({
            error: 'Action must be "mark_paid" or "reject".',
          });
          return;
        }

        const result = await resolveAdminPayoutRequest(String(req.params.id || ''), {
          action,
          reference: typeof reference === 'string' ? reference : undefined,
          adminNote: typeof adminNote === 'string' ? adminNote : undefined,
        });

        if (!result.payout) {
          res.status(result.status || 404).json({
            error: result.error || 'Payout request not found.',
          });
          return;
        }

        res.json({
          payout: result.payout,
          affiliate: result.affiliate,
        });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to resolve payout request.',
        });
      }
    }
  );

  // ---- Batch HPLC COA Passports ----

  app.get('/api/batches', async (_req: Request, res: Response) => {
    try {
      const batches = await listBatches();
      res.json({ batches });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load batch COAs.',
      });
    }
  });

  app.put(
    '/api/admin/batches',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const result = await upsertBatchPassport(req.body || {});
        if (!result.batch) {
          res.status(result.status || 400).json({
            error: result.error || 'Invalid batch COA data.',
          });
          return;
        }
        res.json({ batch: result.batch, batches: result.batches });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to save batch COA.',
        });
      }
    }
  );

  app.delete(
    '/api/admin/batches/:batchCode',
    requireAdminAuth,
    async (req: Request, res: Response) => {
      try {
        const result = await deleteBatchPassport(String(req.params.batchCode || ''));
        if (!result.deleted) {
          res.status(result.status || 404).json({
            error: result.error || 'Batch COA not found.',
          });
          return;
        }
        res.json({ deleted: true, batches: result.batches });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to delete batch COA.',
        });
      }
    }
  );

  // ---- Verified Buyer Reviews ----

  app.get('/api/reviews', async (_req: Request, res: Response) => {
    try {
      const reviews = await listReviews();
      res.json({ reviews });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load reviews.',
      });
    }
  });

  app.post('/api/reviews', async (req: Request, res: Response) => {
    try {
      const {
        author,
        location,
        rating,
        productId,
        skinType,
        verifiedOrderId,
        phone,
        email,
        comment,
      } = req.body || {};

      const result = await createVerifiedReview({
        author: typeof author === 'string' ? author : '',
        location: typeof location === 'string' ? location : undefined,
        rating: Number(rating) || 5,
        productId: typeof productId === 'string' ? productId : '',
        skinType: typeof skinType === 'string' ? (skinType as never) : undefined,
        verifiedOrderId:
          typeof verifiedOrderId === 'string' ? verifiedOrderId : '',
        phone: typeof phone === 'string' ? phone : undefined,
        email: typeof email === 'string' ? email : undefined,
        comment: typeof comment === 'string' ? comment : '',
      });

      if (!result.review) {
        res.status(result.status || 400).json({
          error: result.error || 'Could not submit verified review.',
        });
        return;
      }

      res.status(201).json({ review: result.review });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to post review.',
      });
    }
  });

  app.patch(
    '/api/reviews/:id/helpful',
    async (req: Request, res: Response) => {
      try {
        const result = await toggleHelpfulReview(String(req.params.id || ''));
        if (!result.review) {
          res.status(result.status || 404).json({
            error: result.error || 'Review not found.',
          });
          return;
        }
        res.json({ review: result.review });
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Failed to update helpful vote.',
        });
      }
    }
  );

  // ---- Nepal QR Payment Config & Proof Audit Trail ----

  type GatewayMethod = 'eSewa' | 'Khalti' | 'Kumari Bank';

  interface SubmittedPaymentRecord {
    orderReference: string;
    method: GatewayMethod;
    amountNpr: number;
    transactionId: string;
    remarks?: string;
    receiptImageDataUrl?: string;
    receivingId: string;
    customerName: string;
    customerPhone: string;
    paymentStatus: 'pending_verification' | 'verified' | 'rejected';
    rejectionNote?: string;
    submittedAt: string;
    verifiedAt?: string;
  }

  const PAYMENT_PROOFS = new Map<string, SubmittedPaymentRecord>();

  app.get('/api/payments/config', (_req: Request, res: Response) => {
    res.json({
      merchant: 'CareNest Pvt. Ltd. (Skin AID)',
      currency: 'NPR',
      methods: {
        eSewa: {
          qrPath: '/qr-esewa.jpg',
          receivingId: '9767216045',
          accountName: 'Mithu Gautam Subedi',
        },
        Khalti: {
          qrPath: '/qr-khalti.jpg',
          receivingId: '9767216045',
          accountName: 'Abhishek Subedi',
        },
        'Kumari Bank': {
          qrPath: '/qr-kumari-bank.jpg',
          accountName: 'Kumari Bank Limited QR',
        },
        COD: {
          label: 'Cash on Delivery (COD)',
          requiresPhoneConfirmation: true,
        },
      },
    });
  });

  app.post('/api/payments/submit-proof', (req: Request, res: Response) => {
    const {
      orderReference,
      method,
      amountNpr,
      transactionId,
      remarks,
      receiptImageDataUrl,
      receivingId,
      customerName,
      customerPhone,
    } = req.body || {};

    const validMethod: GatewayMethod | null =
      method === 'eSewa' || method === 'Khalti' || method === 'Kumari Bank'
        ? method
        : null;

    const cleanTxn = typeof transactionId === 'string' ? transactionId.trim() : '';
    const cleanRef =
      typeof orderReference === 'string' && orderReference.trim()
        ? orderReference.trim().toUpperCase()
        : `CN-${Date.now().toString().slice(-4)}`;
    const cleanAmount = Math.round(Number(amountNpr));

    if (!validMethod || !Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      res
        .status(400)
        .json({ error: 'Valid payment method and NPR amount are required.' });
      return;
    }
    if (cleanTxn.length < 4) {
      res.status(400).json({
        error: `Please provide a valid ${validMethod} Transaction ID / Reference Number.`,
      });
      return;
    }

    let safeReceipt: string | undefined;
    if (typeof receiptImageDataUrl === 'string' && receiptImageDataUrl.trim()) {
      safeReceipt = isSafeReceiptDataUrl(receiptImageDataUrl);
      if (!safeReceipt) {
        res.status(400).json({
          error:
            'Invalid receipt image format. Upload PNG, JPEG, or WebP under 700 KB.',
        });
        return;
      }
    }

    const defaultReceivingId =
      validMethod === 'eSewa'
        ? '9767216045 (Mithu Gautam Subedi)'
        : validMethod === 'Khalti'
          ? '9767216045 (Abhishek Subedi)'
          : 'Kumari Bank Limited QR';

    const submittedAt = new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const record: SubmittedPaymentRecord = {
      orderReference: cleanRef,
      method: validMethod,
      amountNpr: cleanAmount,
      transactionId: cleanTxn,
      remarks:
        typeof remarks === 'string' && remarks.trim()
          ? remarks.trim()
          : undefined,
      receiptImageDataUrl: safeReceipt,
      receivingId:
        typeof receivingId === 'string' && receivingId.trim()
          ? receivingId.trim()
          : defaultReceivingId,
      customerName:
        typeof customerName === 'string' && customerName.trim()
          ? customerName.trim()
          : 'CareNest Customer',
      customerPhone:
        typeof customerPhone === 'string' ? customerPhone.trim() : '',
      paymentStatus: 'pending_verification',
      submittedAt,
    };

    PAYMENT_PROOFS.set(cleanRef, record);
    res.status(201).json(record);
  });

  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    try {
      const {
        message,
        history = [],
        mode = 'general',
        portalContext = 'store',
      } = req.body as {
        message?: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
        mode?: ChatMode;
        portalContext?: PortalContext;
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'A non-empty message is required.' });
        return;
      }

      const safeMode: ChatMode = MODEL_BY_MODE[mode] ? mode : 'general';
      const safePortal: PortalContext =
        portalContext === 'shopper' ||
        portalContext === 'creator' ||
        portalContext === 'admin'
          ? portalContext
          : 'store';

      const model = MODEL_BY_MODE[safeMode];
      const thinkingLevel = THINKING_BY_MODE[safeMode];
      const systemInstruction = buildSystemInstruction(safePortal, safeMode);

      const formattedHistory = Array.isArray(history)
        ? history
            .filter(
              (item) =>
                (item?.role === 'user' || item?.role === 'model') &&
                typeof item?.text === 'string' &&
                item.text.trim().length > 0
            )
            .slice(-20)
            .map((item) => ({
              role: item.role,
              parts: [{ text: item.text }],
            }))
        : [];

      const ai = getAiClient();
      const response = await withTransientRetry(async () => {
        const chat = ai.chats.create({
          model,
          history: formattedHistory,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel },
          },
        });
        return chat.sendMessage({ message: message.trim() });
      });

      const replyText = response.text?.trim();
      if (!replyText) {
        res.status(502).json({
          error: `Model ${model} returned an empty response.`,
        });
        return;
      }

      res.json({
        reply: replyText,
        model,
        mode: safeMode,
      });
    } catch (error) {
      const parsed = parseGeminiError(error);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  app.post('/api/gemini/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'audioBase64 payload is required.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && mimeType.startsWith('audio/')
          ? mimeType.split(';')[0]
          : 'audio/webm';

      const ai = getAiClient();
      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe this spoken audio accurately. Preserve any CareNest, SkinAid, Phytomax, eSewa, Khalti, or skincare ingredient names. Output only the clean transcript.',
              },
            ],
          },
        })
      );

      res.json({
        transcript: response.text?.trim() ?? '',
        model: 'gemini-3.5-transcribe',
      });
    } catch (error) {
      const parsed = parseGeminiError(error);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  return app;
}
