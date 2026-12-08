export type PortalView = 'store' | 'shopper' | 'creator' | 'admin';

export type StoreSubView =
  | 'shop'
  | 'catalog'
  | 'product'
  | 'checkout'
  | 'track'
  | 'routine'
  | 'scan'
  | 'reviews';

export interface RoutineBundle {
  id: string;
  title: string;
  subtitle: string;
  concernTag: string;
  productIds: string[];
  bundleDiscountPct: number;
  highlightMetric: string;
}

export interface SkinConcernProtocol {
  id: string;
  label: string;
  summary: string;
  morningNote: string;
  nightNote: string;
  productIds: string[];
}

export type ProductCategory =
  | 'All Formulations'
  | 'Skin Care'
  | 'Sun Care'
  | 'Hair Care'
  | 'Bath & Spa';

export interface Product {
  id: string;
  name: string;
  shortName: string;
  brandLine: string;
  category: Exclude<ProductCategory, 'All Formulations'>;
  priceNpr: number;
  compareAtNpr: number;
  manufacturerCostNpr?: number;
  volume: string;
  rating: number;
  reviewCount: number;
  image: string;
  isPackshot?: boolean;
  batchCode: string;
  originRegion: string;
  keyMetricStat: string;
  keyMetricLabel: string;
  formulationType: string;
  description: string;
  ingredients: string[];
  affiliateCommissionPct: number;
  stockUnits: number;
  featured?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type PaymentMethod =
  | 'eSewa'
  | 'Khalti'
  | 'Kumari Bank'
  | 'COD';

export type OrderPaymentStatus =
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'cod_pending'
  | 'cod_collected';

export type OrderStatus =
  | 'Packing in Lab'
  | 'Dispatched'
  | 'Delivered'
  | 'Cancelled';

export type PromoDiscountType = 'percentage' | 'flat_npr' | 'free_shipping';

export interface PromoOffer {
  id: string;
  code: string;
  title: string;
  discountType: PromoDiscountType;
  discountValue: number;
  minSubtotalNpr: number;
  usageLimit?: number;
  expiresAt?: string;
  active: boolean;
  showInBanner: boolean;
  bannerText?: string;
  redemptionCount: number;
  totalDiscountGivenNpr: number;
  createdAt: string;
}

export interface StoreOfferSettings {
  freeGiftThresholdNpr: number;
  freeGiftLabel: string;
  freeDeliveryThresholdNpr: number;
  deliveryFeeNpr: number;
  valleyFeeNpr?: number;
  regionalFeeNpr?: number;
  outsideValleyFeeNpr?: number;
}

export interface OrderLineItem {
  productId: string;
  quantity: number;
}

export interface Order {
  id: string;
  date: string;
  customerName: string;
  customerEmail?: string;
  phone: string;
  address: string;
  city: string;
  itemsSummary: string;
  items?: OrderLineItem[];
  subtotalNpr: number;
  discountNpr: number;
  totalNpr: number;
  deliveryFeeNpr?: number;
  deliveryZoneLabel?: string;
  promoCodeUsed?: string;
  promoDiscountNpr?: number;
  promoLabel?: string;
  affiliateCodeUsed?: string;
  affiliateCommissionNpr?: number;
  commissionSettled?: boolean;
  paymentMethod: PaymentMethod;
  paymentCollected: boolean;
  paymentStatus: OrderPaymentStatus;
  paymentTransactionId?: string;
  paymentRemarks?: string;
  paymentReceiptUrl?: string;
  paymentReceivingId?: string;
  paymentSubmittedAt?: string;
  paymentVerifiedAt?: string;
  paymentRejectionNote?: string;
  paymentGatewayMode?: 'Live' | 'Sandbox';
  status: OrderStatus;
  cancelledAt?: string;
  courierChannel: string;
}

export interface RoutineStep {
  id: string;
  timeOfDay: 'Morning' | 'Midday' | 'Night';
  title: string;
  scheduledTime: string;
  productName: string;
  completed: boolean;
}

export type ReviewSkinType =
  | 'All Skin Types'
  | 'Oily & Acne-Prone'
  | 'Dry & Sensitive'
  | 'Melasma & Sun Care'
  | 'Hair & Scalp';

export interface Review {
  id: string;
  author: string;
  location: string;
  rating: number;
  date: string;
  productId: string;
  skinType?: ReviewSkinType;
  verifiedOrderId?: string;
  comment: string;
  helpfulCount: number;
  helpfulVoted?: boolean;
  verified: boolean;
}

export interface BatchPassport {
  batchCode: string;
  coaNumber: string;
  title: string;
  productName: string;
  origin: string;
  formulatedBy: string;
  activeComplex: string;
  labStatus: string;
  validUntil: string;
  activeAssay: string;
  phBalance: string;
  heavyMetals: string;
  microbialCount: string;
  hplcPeaks: Array<{
    compound: string;
    retentionMin: number;
    intensityPct: number;
    wavelengthNm: number;
  }>;
}

export interface BotanicalSupplier {
  id: string;
  name: string;
  region: string;
  specialty: string;
  verified: boolean;
  harvestedKg: number;
  directPayoutNpr: number;
  wagePremiumPct: number;
  ledgerEntries: Array<{
    date: string;
    lot: string;
    weightKg: number;
    payoutNpr: number;
    channel: string;
  }>;
}

export interface CreatorCommissionEntry {
  id: string;
  orderId: string;
  date: string;
  productSummary: string;
  orderTotalNpr: number;
  commissionNpr: number;
  status: 'Settled' | 'Pending Delivery';
}

export interface CreatorPayoutRecord {
  id: string;
  creatorPartnerId?: string;
  creatorName?: string;
  date: string;
  channel: 'eSewa' | 'Khalti';
  walletId?: string;
  amountNpr: number;
  reference: string;
  status: 'Paid' | 'Queued' | 'Rejected';
  paidAt?: string;
  adminNote?: string;
}

export interface CreatorProfile {
  creatorPartnerId: string;
  fullName: string;
  email?: string;
  instagramHandle: string;
  tiktokHandle: string;
  audienceTier: string;
  deliveryAddress: string;
  referralCode: string;
  balanceNpr: number;
  payoutTierPct: number;
  clicks: number;
  orders: number;
  conversionRatePct: number;
  enrolled: boolean;
  commissionHistory: CreatorCommissionEntry[];
  payoutHistory: CreatorPayoutRecord[];
}

export interface AdminAffiliateAccount {
  id: string;
  creatorPartnerId: string;
  name: string;
  email?: string;
  phone?: string;
  handle: string;
  tiktokHandle?: string;
  deliveryAddress?: string;
  referralCode: string;
  passcode?: string;
  tierPct: number;
  clicks: number;
  orders: number;
  grossSalesNpr: number;
  payableCommissionNpr: number;
  payoutChannel: 'eSewa' | 'Khalti';
  status: 'Active' | 'Pending Review' | 'Suspended';
  createdAt?: string;
  createdByAdmin?: string;
}

export interface CreatorProductCommissionRule {
  id: string;
  creatorPartnerId: string;
  productId: string;
  commissionPct: number;
  updatedAt?: string;
}

export interface ShopperProfile {
  fullName: string;
  email?: string;
  phone: string;
  city: string;
  address: string;
  skinFocus?: string;
  primaryGoal?: string;
  preferredPayment?: PaymentMethod;
  preferredWallet?: PaymentMethod;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  memberSince: string;
}

export type ShopperAccount = ShopperProfile;

