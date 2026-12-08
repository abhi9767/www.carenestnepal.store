import { useState, useEffect, FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FlaskConical,
  Loader2,
  Sprout,
  Users,
  LayoutGrid,
  PackageCheck,
  Boxes,
  Search,
  ShieldAlert,
  ChevronRight,
  Plus,
  UserPlus,
  Copy,
  Check,
  KeyRound,
  RefreshCw,
  Pencil,
  Save,
  X,
  PackagePlus,
  Tag,
  Trash2,
  Megaphone,
  Gift,
  Calendar,
  FileImage,
  FileText,
} from 'lucide-react';
import {
  BATCH_PASSPORTS,
  BOTANICAL_SUPPLIERS,
  CARENEST_IMAGES,
} from '../data/carenestData';
import {
  AdminAffiliateAccount,
  BatchPassport,
  CreatorPayoutRecord,
  CreatorProductCommissionRule,
  CreatorProfile,
  Order,
  OrderPaymentStatus,
  OrderStatus,
  Product,
  ProductCategory,
  PromoDiscountType,
  PromoOffer,
  StoreOfferSettings,
} from '../types';
import { ResilientImage } from './ResilientImage';
import { BatchQrCode } from './BatchQrCode';
import { OrderInvoiceModal } from './OrderInvoiceModal';
import { downloadCsvFile } from '../utils/csv';
import {
  formatPromoBenefitLabel,
  isPromoAtUsageLimit,
  isPromoExpired,
} from '../utils/pricing';
import { resolveCommissionRate } from '../utils/commission';

const SAFE_RECEIPT_RE =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

interface AdminPortalProps {
  orders: Order[];
  products: Product[];
  creatorProfile: CreatorProfile;
  affiliates: AdminAffiliateAccount[];
  commissionRules?: CreatorProductCommissionRule[];
  promoOffers: PromoOffer[];
  offerSettings: StoreOfferSettings;
  batches?: BatchPassport[];
  payoutRequests?: CreatorPayoutRecord[];
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onVerifyOrderPayment: (orderId: string) => void;
  onRejectOrderPayment: (orderId: string, note: string) => void;
  onMarkCodCollected: (orderId: string) => void;
  onApproveAffiliate: (affiliateId: string) => void;
  onToggleAffiliateStatus: (affiliateId: string) => void;
  onChangeAffiliateTier: (affiliateId: string, tierPct: number) => void;
  onSettleAffiliatePayout: (affiliateId: string) => void;
  onUpsertCommissionRule?: (payload: {
    creatorPartnerId: string;
    productId: string;
    commissionPct: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteCommissionRule?: (
    creatorPartnerId: string,
    productId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onResolvePayout?: (
    payoutId: string,
    payload: {
      action: 'mark_paid' | 'reject';
      reference?: string;
      adminNote?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpsertBatch?: (
    batch: BatchPassport
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteBatch?: (
    batchCode: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRestockProduct: (productId: string, deltaUnits: number) => void;
  onUpdateProductCommission: (productId: string, pct: number) => void;
  onAddProduct: (
    payload: Omit<Product, 'id' | 'rating' | 'reviewCount'> & { id?: string }
  ) => void;
  onUpdateProductPricing: (
    productId: string,
    pricing: {
      priceNpr: number;
      compareAtNpr: number;
      manufacturerCostNpr: number;
      affiliateCommissionPct?: number;
      stockUnits?: number;
    }
  ) => void;
  onDeleteProduct?: (
    productId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onAddAffiliate: (payload: {
    creatorPartnerId: string;
    name: string;
    email: string;
    phone: string;
    handle: string;
    referralCode: string;
    passcode: string;
    tierPct: number;
    payoutChannel: 'eSewa' | 'Khalti';
  }) => void;
  onCreatePromoOffer: (
    payload: Omit<
      PromoOffer,
      'id' | 'redemptionCount' | 'totalDiscountGivenNpr' | 'createdAt'
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdatePromoOffer: (
    offerId: string,
    updates: Partial<PromoOffer>
  ) => Promise<void> | void;
  onDeletePromoOffer: (offerId: string) => Promise<void> | void;
  onUpdateOfferSettings: (settings: StoreOfferSettings) => Promise<void> | void;
  onRefreshData?: () => Promise<void> | void;
}

type AdminSection =
  | 'overview'
  | 'orders'
  | 'affiliates'
  | 'inventory'
  | 'offers'
  | 'lab';

const ADMIN_NAV: Array<{
  id: AdminSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'overview', label: 'Executive Overview', icon: LayoutGrid },
  { id: 'orders', label: 'Orders & Fulfillment', icon: PackageCheck },
  { id: 'affiliates', label: 'Creator Affiliates', icon: Users },
  { id: 'inventory', label: 'Inventory & Pricing', icon: Boxes },
  { id: 'offers', label: 'Offers & Discounts', icon: Tag },
  { id: 'lab', label: 'Lab Quality & HPLC', icon: FlaskConical },
];

const PACKSHOT_PRESETS: Array<{ label: string; url: string }> = [
  { label: 'Herbo-Mineral Sunscreen Tube', url: CARENEST_IMAGES.sunscreen },
  { label: 'Herbal Foaming Face Wash', url: CARENEST_IMAGES.faceWash },
  { label: 'Repairing Facial Toner', url: CARENEST_IMAGES.toner },
  { label: 'Deep Cleansing Milk', url: CARENEST_IMAGES.cleansingMilk },
  { label: 'Pure Aloe Soothing Gel', url: CARENEST_IMAGES.aloeGel },
  { label: 'Goat Milk Saffron Soap', url: CARENEST_IMAGES.goatMilkSoap },
  { label: 'Ayurvedic Hair Shampoo', url: CARENEST_IMAGES.hairShampoo },
  { label: 'Botanical Night Cream', url: CARENEST_IMAGES.nightCream },
  { label: 'Himalayan Rose Water Mist', url: CARENEST_IMAGES.roseWater },
  { label: 'Hydra Facial Kit', url: CARENEST_IMAGES.hydraFacial },
];

export function AdminPortal({
  orders,
  products,
  creatorProfile,
  affiliates,
  commissionRules = [],
  promoOffers,
  offerSettings,
  batches,
  payoutRequests,
  onUpdateOrderStatus,
  onVerifyOrderPayment,
  onRejectOrderPayment,
  onMarkCodCollected,
  onApproveAffiliate,
  onToggleAffiliateStatus,
  onChangeAffiliateTier,
  onSettleAffiliatePayout,
  onUpsertCommissionRule,
  onDeleteCommissionRule,
  onResolvePayout,
  onUpsertBatch,
  onDeleteBatch,
  onRestockProduct,
  onUpdateProductCommission,
  onAddProduct,
  onUpdateProductPricing,
  onDeleteProduct,
  onAddAffiliate,
  onCreatePromoOffer,
  onUpdatePromoOffer,
  onDeletePromoOffer,
  onUpdateOfferSettings,
  onRefreshData,
}: AdminPortalProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'All' | OrderStatus
  >('All');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<
    'All' | OrderPaymentStatus
  >('All');
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectionNoteDraft, setRejectionNoteDraft] = useState('');
  const [orderActionNote, setOrderActionNote] = useState<string | null>(null);
  const [viewingReceiptOrder, setViewingReceiptOrder] = useState<Order | null>(
    null
  );
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [resolvingPayoutId, setResolvingPayoutId] = useState<string | null>(
    null
  );
  const [payoutResolveAction, setPayoutResolveAction] = useState<
    'mark_paid' | 'reject'
  >('mark_paid');
  const [payoutRefDraft, setPayoutRefDraft] = useState('');
  const [payoutNoteDraft, setPayoutNoteDraft] = useState('');
  const [payoutQueueBusyId, setPayoutQueueBusyId] = useState<string | null>(
    null
  );

  const [affiliateSearch, setAffiliateSearch] = useState('');
  const [affiliateActionNote, setAffiliateActionNote] = useState<string | null>(
    null
  );
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [newPartnerId, setNewPartnerId] = useState(
    () => `CN-CR-${Math.floor(1005 + Math.random() * 8900)}`
  );
  const [newCreatorName, setNewCreatorName] = useState('');
  const [newCreatorEmail, setNewCreatorEmail] = useState('');
  const [newCreatorPhone, setNewCreatorPhone] = useState('+977 98');
  const [newCreatorHandle, setNewCreatorHandle] = useState('');
  const [newCreatorCode, setNewCreatorCode] = useState('');
  const [newCreatorPasscode, setNewCreatorPasscode] = useState(
    () => `Care#${Math.floor(1000 + Math.random() * 8999)}`
  );
  const [newCreatorTier, setNewCreatorTier] = useState(5);
  const [newCreatorWallet, setNewCreatorWallet] = useState<'eSewa' | 'Khalti'>(
    'eSewa'
  );
  const [issuedPartnerCard, setIssuedPartnerCard] = useState<{
    creatorPartnerId: string;
    name: string;
    referralCode: string;
    passcode: string;
    tierPct: number;
  } | null>(null);
  const [copiedCredId, setCopiedCredId] = useState<string | null>(null);

  const [overrideCreatorId, setOverrideCreatorId] = useState<string>(
    () => affiliates[0]?.creatorPartnerId || ''
  );
  const [overrideProductId, setOverrideProductId] = useState<string>(
    () => products[0]?.id || ''
  );
  const [overridePctDraft, setOverridePctDraft] = useState<string>('10');
  const [overrideFilterCreatorId, setOverrideFilterCreatorId] =
    useState<string>('ALL');
  const [overrideBusy, setOverrideBusy] = useState(false);
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [overrideNotice, setOverrideNotice] = useState<string | null>(null);

  useEffect(() => {
    if (
      affiliates.length > 0 &&
      !affiliates.some((a) => a.creatorPartnerId === overrideCreatorId)
    ) {
      setOverrideCreatorId(affiliates[0].creatorPartnerId);
    }
  }, [affiliates, overrideCreatorId]);

  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.id === overrideProductId)) {
      setOverrideProductId(products[0].id);
    }
  }, [products, overrideProductId]);

  const handleSaveCommissionOverride = async (e: FormEvent) => {
    e.preventDefault();
    setOverrideError(null);
    setOverrideNotice(null);
    if (!onUpsertCommissionRule) {
      setOverrideError('Commission override handler is unavailable.');
      return;
    }
    const cleanCreator = overrideCreatorId.trim();
    const cleanProduct = overrideProductId.trim();
    const parsedPct = Number(overridePctDraft);
    if (!cleanCreator || !cleanProduct) {
      setOverrideError('Select both a Creator Partner and a Skin AID SKU.');
      return;
    }
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 99) {
      setOverrideError('Commission rate must be between 0% and 99%.');
      return;
    }
    setOverrideBusy(true);
    try {
      const res = await onUpsertCommissionRule({
        creatorPartnerId: cleanCreator,
        productId: cleanProduct,
        commissionPct: Math.round(parsedPct * 10) / 10,
      });
      if (!res.ok) {
        setOverrideError(res.error || 'Failed to save commission override.');
        return;
      }
      const creatorName =
        affiliates.find((a) => a.creatorPartnerId === cleanCreator)?.name ||
        cleanCreator;
      const prodName =
        products.find((p) => p.id === cleanProduct)?.shortName || cleanProduct;
      setOverrideNotice(
        `Saved ${Math.round(parsedPct * 10) / 10}% override for ${creatorName} on ${prodName}.`
      );
      setTimeout(() => setOverrideNotice(null), 5000);
    } finally {
      setOverrideBusy(false);
    }
  };

  const handleRemoveCommissionOverride = async (
    creatorPartnerId: string,
    productId: string,
    ruleId: string
  ) => {
    if (!onDeleteCommissionRule || deletingRuleId) return;
    setOverrideError(null);
    setOverrideNotice(null);
    setDeletingRuleId(ruleId);
    try {
      const res = await onDeleteCommissionRule(creatorPartnerId, productId);
      if (!res.ok) {
        setOverrideError(res.error || 'Could not remove commission override.');
        return;
      }
      setOverrideNotice(
        `Removed custom override for ${creatorPartnerId}. Standard tier/cap rate restored.`
      );
      setTimeout(() => setOverrideNotice(null), 4000);
    } finally {
      setDeletingRuleId(null);
    }
  };

  const [selectedBatchCode, setSelectedBatchCode] =
    useState<string>('SA-26-501');
  const [expandedSupplierId, setExpandedSupplierId] = useState<string | null>(
    'sup-chitwan-phyto'
  );
  const [activePeakIdx, setActivePeakIdx] = useState<number>(0);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [inventoryFilter, setInventoryFilter] = useState<'all' | 'low_out'>(
    'all'
  );

  // Offers & Discounts state
  const [offerActionNote, setOfferActionNote] = useState<string | null>(null);
  const [offerErrorNote, setOfferErrorNote] = useState<string | null>(null);
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  const [confirmDeleteOfferId, setConfirmDeleteOfferId] = useState<string | null>(
    null
  );
  const [promoCodeDraft, setPromoCodeDraft] = useState('');
  const [promoTitleDraft, setPromoTitleDraft] = useState('');
  const [promoTypeDraft, setPromoTypeDraft] =
    useState<PromoDiscountType>('percentage');
  const [promoValueDraft, setPromoValueDraft] = useState('15');
  const [promoMinSubtotalDraft, setPromoMinSubtotalDraft] = useState('1500');
  const [promoUsageLimitDraft, setPromoUsageLimitDraft] = useState('250');
  const [promoExpiresAtDraft, setPromoExpiresAtDraft] = useState('2026-12-31');
  const [promoActiveDraft, setPromoActiveDraft] = useState(true);
  const [promoBannerDraft, setPromoBannerDraft] = useState(false);
  const [promoBannerTextDraft, setPromoBannerTextDraft] = useState('');

  const [freeGiftThresholdDraft, setFreeGiftThresholdDraft] = useState(
    String(offerSettings.freeGiftThresholdNpr)
  );
  const [freeGiftLabelDraft, setFreeGiftLabelDraft] = useState(
    offerSettings.freeGiftLabel
  );
  const [freeDeliveryThresholdDraft, setFreeDeliveryThresholdDraft] = useState(
    String(offerSettings.freeDeliveryThresholdNpr)
  );
  const [deliveryFeeDraft, setDeliveryFeeDraft] = useState(
    String(offerSettings.deliveryFeeNpr)
  );
  const [zoneValleyFeeDraft, setZoneValleyFeeDraft] = useState(
    String(offerSettings.valleyFeeNpr ?? 100)
  );
  const [zoneRegionalFeeDraft, setZoneRegionalFeeDraft] = useState(
    String(offerSettings.regionalFeeNpr ?? 120)
  );
  const [zoneOutsideFeeDraft, setZoneOutsideFeeDraft] = useState(
    String(offerSettings.outsideValleyFeeNpr ?? 180)
  );

  // Batch COA CRUD State
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [batchCodeDraft, setBatchCodeDraft] = useState('');
  const [batchCoaDraft, setBatchCoaDraft] = useState('');
  const [batchTitleDraft, setBatchTitleDraft] = useState(
    'Phytomax Care Lab Certificate of Analysis'
  );
  const [batchProductDraft, setBatchProductDraft] = useState('');
  const [batchOriginDraft, setBatchOriginDraft] = useState(
    'Bharatpur-16, Chitwan, Nepal'
  );
  const [batchComplexDraft, setBatchComplexDraft] = useState('');
  const [batchStatusDraft, setBatchStatusDraft] = useState(
    'Verified · Heavy-Metal & pH Passed'
  );
  const [batchValidDraft, setBatchValidDraft] = useState('Nov 2028');
  const [batchAssayDraft, setBatchAssayDraft] = useState('');
  const [batchPhDraft, setBatchPhDraft] = useState('pH 5.6 (Dermatological Target)');
  const [batchMetalsDraft, setBatchMetalsDraft] = useState('< 0.01 ppm (Pb/As Clear)');
  const [batchMicrobialDraft, setBatchMicrobialDraft] = useState('< 10 CFU/g (Pass)');
  const [batchBusy, setBatchBusy] = useState(false);

  useEffect(() => {
    setFreeGiftThresholdDraft(String(offerSettings.freeGiftThresholdNpr));
    setFreeGiftLabelDraft(offerSettings.freeGiftLabel);
    setFreeDeliveryThresholdDraft(
      String(offerSettings.freeDeliveryThresholdNpr)
    );
    setDeliveryFeeDraft(String(offerSettings.deliveryFeeNpr));
    setZoneValleyFeeDraft(String(offerSettings.valleyFeeNpr ?? 100));
    setZoneRegionalFeeDraft(String(offerSettings.regionalFeeNpr ?? 120));
    setZoneOutsideFeeDraft(String(offerSettings.outsideValleyFeeNpr ?? 180));
  }, [
    offerSettings.freeGiftThresholdNpr,
    offerSettings.freeGiftLabel,
    offerSettings.freeDeliveryThresholdNpr,
    offerSettings.deliveryFeeNpr,
    offerSettings.valleyFeeNpr,
    offerSettings.regionalFeeNpr,
    offerSettings.outsideValleyFeeNpr,
  ]);

  const notifyOfferAction = (msg: string) => {
    setOfferActionNote(msg);
    setOfferErrorNote(null);
    setTimeout(() => setOfferActionNote(null), 5000);
  };

  const resetPromoForm = () => {
    setEditingOfferId(null);
    setPromoCodeDraft('');
    setPromoTitleDraft('');
    setPromoTypeDraft('percentage');
    setPromoValueDraft('15');
    setPromoMinSubtotalDraft('1500');
    setPromoUsageLimitDraft('250');
    setPromoExpiresAtDraft('2026-12-31');
    setPromoActiveDraft(true);
    setPromoBannerDraft(false);
    setPromoBannerTextDraft('');
  };

  const startEditPromo = (offer: PromoOffer) => {
    setEditingOfferId(offer.id);
    setPromoCodeDraft(offer.code);
    setPromoTitleDraft(offer.title);
    setPromoTypeDraft(offer.discountType);
    setPromoValueDraft(String(offer.discountValue));
    setPromoMinSubtotalDraft(String(offer.minSubtotalNpr));
    setPromoUsageLimitDraft(
      offer.usageLimit != null ? String(offer.usageLimit) : ''
    );
    setPromoExpiresAtDraft(offer.expiresAt || '');
    setPromoActiveDraft(offer.active);
    setPromoBannerDraft(offer.showInBanner);
    setPromoBannerTextDraft(offer.bannerText || '');
    setOfferErrorNote(null);
  };

  const handleSavePromoSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setOfferErrorNote(null);
    const cleanCode = promoCodeDraft
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const cleanTitle = promoTitleDraft.trim();
    if (cleanCode.length < 3 || !cleanTitle) {
      setOfferErrorNote(
        'Enter a promo code (3+ letters/numbers) and a campaign title.'
      );
      return;
    }

    const numericVal =
      promoTypeDraft === 'free_shipping'
        ? 0
        : promoTypeDraft === 'percentage'
          ? Math.min(99, Math.max(1, Math.round(Number(promoValueDraft) || 10)))
          : Math.max(1, Math.round(Number(promoValueDraft) || 100));
    const minSub = Math.max(0, Math.round(Number(promoMinSubtotalDraft) || 0));
    const usageLim =
      promoUsageLimitDraft.trim() && Number(promoUsageLimitDraft) > 0
        ? Math.round(Number(promoUsageLimitDraft))
        : undefined;
    const expiresAt = promoExpiresAtDraft.trim() || undefined;
    const bannerText = promoBannerTextDraft.trim() || undefined;

    if (editingOfferId) {
      await onUpdatePromoOffer(editingOfferId, {
        code: cleanCode,
        title: cleanTitle,
        discountType: promoTypeDraft,
        discountValue: numericVal,
        minSubtotalNpr: minSub,
        usageLimit: usageLim,
        expiresAt,
        active: promoActiveDraft,
        showInBanner: promoBannerDraft,
        bannerText,
      });
      notifyOfferAction(`Updated promo campaign ${cleanCode}.`);
      resetPromoForm();
      return;
    }

    const res = await onCreatePromoOffer({
      code: cleanCode,
      title: cleanTitle,
      discountType: promoTypeDraft,
      discountValue: numericVal,
      minSubtotalNpr: minSub,
      usageLimit: usageLim,
      expiresAt,
      active: promoActiveDraft,
      showInBanner: promoBannerDraft,
      bannerText,
    });
    if (!res.ok) {
      setOfferErrorNote(res.error || 'Could not create promo campaign.');
      return;
    }
    notifyOfferAction(`Created live promo campaign ${cleanCode}.`);
    resetPromoForm();
  };

  const handleSaveOfferSettingsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const valleyFee = Math.max(0, Math.round(Number(zoneValleyFeeDraft) || 0));
    const nextSettings: StoreOfferSettings = {
      freeGiftThresholdNpr: Math.max(
        0,
        Math.round(Number(freeGiftThresholdDraft) || 0)
      ),
      freeGiftLabel:
        freeGiftLabelDraft.trim() || 'Free Chitwan Lab Travel Rose Mist',
      freeDeliveryThresholdNpr: Math.max(
        0,
        Math.round(Number(freeDeliveryThresholdDraft) || 0)
      ),
      deliveryFeeNpr: Math.max(0, Math.round(Number(deliveryFeeDraft) || valleyFee)),
      valleyFeeNpr: valleyFee,
      regionalFeeNpr: Math.max(0, Math.round(Number(zoneRegionalFeeDraft) || 0)),
      outsideValleyFeeNpr: Math.max(
        0,
        Math.round(Number(zoneOutsideFeeDraft) || 0)
      ),
    };
    await onUpdateOfferSettings(nextSettings);
    notifyOfferAction(
      `Saved automatic cart & zone delivery rules: Free gift at NPR ${nextSettings.freeGiftThresholdNpr.toLocaleString()} · Free delivery at NPR ${nextSettings.freeDeliveryThresholdNpr.toLocaleString()} (Zones: NPR ${nextSettings.valleyFeeNpr}/${nextSettings.regionalFeeNpr}/${nextSettings.outsideValleyFeeNpr}).`
    );
  };

  // Add Product & Inline Pricing state
  const [showAddProductForm, setShowAddProductForm] = useState(false);
  const [productActionNote, setProductActionNote] = useState<string | null>(
    null
  );
  const [newProdName, setNewProdName] = useState('');
  const [newProdShortName, setNewProdShortName] = useState('');
  const [newProdCategory, setNewProdCategory] =
    useState<Exclude<ProductCategory, 'All Formulations'>>('Skin Care');
  const [newProdVolume, setNewProdVolume] = useState('50 gm');
  const [newProdBatchCode, setNewProdBatchCode] = useState('SA-26-511');
  const [newProdFormulation, setNewProdFormulation] = useState(
    'Herbo-Botanical Complex'
  );
  const [newProdMetricStat, setNewProdMetricStat] = useState('10% ACT');
  const [newProdMetricLabel, setNewProdMetricLabel] = useState(
    'Chitwan GMP Standardized'
  );
  const [newProdMfgCost, setNewProdMfgCost] = useState('680');
  const [newProdPrice, setNewProdPrice] = useState('1390');
  const [newProdCompareAt, setNewProdCompareAt] = useState('1590');
  const [newProdCommPct, setNewProdCommPct] = useState<number>(5);
  const [newProdStock, setNewProdStock] = useState('250');
  const [newProdImagePreset, setNewProdImagePreset] = useState<string>(
    CARENEST_IMAGES.nightCream
  );
  const [newProdCustomImage, setNewProdCustomImage] = useState('');
  const [newProdIngredients, setNewProdIngredients] = useState(
    'Himalayan Sea Buckthorn, Niacinamide 5%, Licorice Root, Centella Asiatica'
  );
  const [newProdDescription, setNewProdDescription] = useState('');
  const [newProdFeatured, setNewProdFeatured] = useState(true);

  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editMfgCost, setEditMfgCost] = useState('');
  const [editPriceNpr, setEditPriceNpr] = useState('');
  const [editCompareAtNpr, setEditCompareAtNpr] = useState('');
  const [editCommPct, setEditCommPct] = useState<number>(5);
  const [editStockUnits, setEditStockUnits] = useState('');
  const [deleteCandidateProduct, setDeleteCandidateProduct] =
    useState<Product | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [deleteProductError, setDeleteProductError] = useState<string | null>(
    null
  );
  const [productErrorNote, setProductErrorNote] = useState<string | null>(null);

  const parsedNewMfg = Math.max(0, Number(newProdMfgCost) || 0);
  const parsedNewPrice = Math.max(1, Number(newProdPrice) || 0);
  const parsedNewCompare = Math.max(parsedNewPrice, Number(newProdCompareAt) || 0);
  const parsedNewComm = Math.round(
    parsedNewPrice * (Math.min(99, Math.max(0, newProdCommPct)) / 100)
  );
  const parsedNewNetProfit = Math.max(0, parsedNewPrice - parsedNewMfg - parsedNewComm);
  const parsedNewMarginPct =
    parsedNewPrice > 0 ? Math.round((parsedNewNetProfit / parsedNewPrice) * 100) : 0;

  const notifyProductAction = (msg: string) => {
    setProductErrorNote(null);
    setProductActionNote(msg);
    setTimeout(() => setProductActionNote(null), 5000);
  };

  const notifyProductError = (msg: string) => {
    setProductActionNote(null);
    setProductErrorNote(msg);
  };

  const openDeleteProductModal = (product: Product) => {
    if (isDeletingProduct) return;
    setDeleteProductError(null);
    setDeleteCandidateProduct(product);
  };

  const closeDeleteProductModal = () => {
    if (isDeletingProduct) return;
    setDeleteProductError(null);
    setDeleteCandidateProduct(null);
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteCandidateProduct || isDeletingProduct) return;
    if (!onDeleteProduct) {
      setDeleteProductError('Delete handler is unavailable.');
      return;
    }

    const target = deleteCandidateProduct;
    setIsDeletingProduct(true);
    setDeleteProductError(null);

    try {
      const result = await onDeleteProduct(target.id);
      if (!result.ok) {
        const msg =
          result.error ||
          `Could not delete "${target.shortName}" (${target.batchCode}). Please try again.`;
        setDeleteProductError(msg);
        notifyProductError(msg);
        return;
      }

      if (editingProductId === target.id) {
        setEditingProductId(null);
      }
      setDeleteCandidateProduct(null);
      setDeleteProductError(null);
      notifyProductAction(
        `Deleted "${target.shortName}" (Batch ${target.batchCode} · SKU ${target.id}) from Inventory & Storefront.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `Failed to delete "${target.shortName}".`;
      setDeleteProductError(msg);
      notifyProductError(msg);
    } finally {
      setIsDeletingProduct(false);
    }
  };

  const handleCreateProductSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newProdName.trim();
    if (!cleanName || parsedNewPrice <= 0) return;

    const shortName =
      newProdShortName.trim() ||
      cleanName.replace(/^SkinAid\s+/i, '').trim() ||
      cleanName;
    const resolvedImage =
      newProdImagePreset === 'custom'
        ? newProdCustomImage.trim() || CARENEST_IMAGES.sunscreen
        : newProdImagePreset;
    const ingredientsList = newProdIngredients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    onAddProduct({
      name: cleanName.toLowerCase().startsWith('skinaid')
        ? cleanName
        : `SkinAid ${cleanName}`,
      shortName,
      brandLine: `SkinAid · ${newProdCategory}`,
      category: newProdCategory,
      priceNpr: parsedNewPrice,
      compareAtNpr: parsedNewCompare,
      manufacturerCostNpr: parsedNewMfg,
      volume: newProdVolume.trim() || '50 gm',
      image: resolvedImage,
      batchCode: newProdBatchCode.trim().toUpperCase() || 'SA-26-511',
      originRegion: 'Phytomax Care · Chitwan',
      keyMetricStat: newProdMetricStat.trim() || 'GMP Batch',
      keyMetricLabel: newProdMetricLabel.trim() || 'Botanical Active Standard',
      formulationType: newProdFormulation.trim() || 'Botanical Formulation',
      description:
        newProdDescription.trim() ||
        `Contract-manufactured for CareNest by Phytomax Care Pvt. Ltd. (Bharatpur-16, Chitwan). Formulated for Nepali climate barrier support.`,
      ingredients:
        ingredientsList.length > 0
          ? ingredientsList
          : ['Phytomax Standardized Botanical Actives', 'Niacinamide & Herbal Base'],
      affiliateCommissionPct: Math.min(
        99,
        Math.max(0, Math.round(newProdCommPct * 10) / 10)
      ),
      stockUnits: Math.max(0, Number(newProdStock) || 0),
      featured: newProdFeatured,
    });

    notifyProductAction(
      `Added "${shortName}" at NPR ${parsedNewPrice.toLocaleString()} (3P Cost NPR ${parsedNewMfg.toLocaleString()}, ${Math.min(99, Math.max(0, newProdCommPct))}% Comm., ${Math.max(0, Number(newProdStock) || 0)} units) — now live on Skin AID Storefront.`
    );
    setNewProdName('');
    setNewProdShortName('');
    setNewProdDescription('');
    setNewProdBatchCode(`SA-26-${Math.floor(512 + Math.random() * 80)}`);
    setShowAddProductForm(false);
  };

  const beginEditPricing = (p: Product) => {
    setEditingProductId(p.id);
    setEditMfgCost(
      String(p.manufacturerCostNpr ?? Math.round(p.priceNpr * 0.44))
    );
    setEditPriceNpr(String(p.priceNpr));
    setEditCompareAtNpr(String(p.compareAtNpr));
    setEditCommPct(Math.min(99, Math.max(0, p.affiliateCommissionPct)));
    setEditStockUnits(String(p.stockUnits));
  };

  const saveEditPricing = (p: Product) => {
    const nextPrice = Math.max(1, Math.round(Number(editPriceNpr) || p.priceNpr));
    const nextCompare = Math.max(
      nextPrice,
      Math.round(Number(editCompareAtNpr) || nextPrice)
    );
    const nextMfg = Math.max(
      0,
      Math.round(
        Number(editMfgCost) ||
          p.manufacturerCostNpr ||
          Math.round(nextPrice * 0.44)
      )
    );
    const nextComm = Math.min(
      99,
      Math.max(0, Math.round(editCommPct * 10) / 10)
    );
    const parsedStock = Number(editStockUnits);
    const nextStock = Number.isFinite(parsedStock)
      ? Math.max(0, Math.round(parsedStock))
      : p.stockUnits;

    onUpdateProductPricing(p.id, {
      priceNpr: nextPrice,
      compareAtNpr: nextCompare,
      manufacturerCostNpr: nextMfg,
      affiliateCommissionPct: nextComm,
      stockUnits: nextStock,
    });
    setEditingProductId(null);
    notifyProductAction(
      `Updated "${p.shortName}": Retail NPR ${nextPrice.toLocaleString()} · 3P Cost NPR ${nextMfg.toLocaleString()} · ${nextComm}% Comm. · ${nextStock} stock units.`
    );
  };

  const batchList: BatchPassport[] =
    batches && batches.length > 0 ? batches : Object.values(BATCH_PASSPORTS);

  const activeCoa =
    batchList.find((b) => b.batchCode === selectedBatchCode) ||
    batchList[0] ||
    BATCH_PASSPORTS['SA-26-501'];

  const openBatchEditor = (existing?: BatchPassport) => {
    if (existing) {
      setBatchCodeDraft(existing.batchCode);
      setBatchCoaDraft(existing.coaNumber);
      setBatchTitleDraft(existing.title);
      setBatchProductDraft(existing.productName);
      setBatchOriginDraft(existing.origin);
      setBatchComplexDraft(existing.activeComplex);
      setBatchStatusDraft(existing.labStatus);
      setBatchValidDraft(existing.validUntil);
      setBatchAssayDraft(existing.activeAssay);
      setBatchPhDraft(existing.phBalance);
      setBatchMetalsDraft(existing.heavyMetals);
      setBatchMicrobialDraft(existing.microbialCount);
    } else {
      const nextNum = 511 + batchList.length;
      setBatchCodeDraft(`SA-26-${nextNum}`);
      setBatchCoaDraft(`COA-PHY-${nextNum}`);
      setBatchTitleDraft('Phytomax Care Lab Certificate of Analysis');
      setBatchProductDraft(products[0]?.name || 'SkinAid Formulation');
      setBatchOriginDraft('Bharatpur-16, Chitwan, Nepal');
      setBatchComplexDraft('Botanical HPLC Standardized Complex');
      setBatchStatusDraft('Verified · Heavy-Metal & pH Passed');
      setBatchValidDraft('Nov 2028');
      setBatchAssayDraft('Standardized Botanical Assay Passed (98.6%)');
      setBatchPhDraft('pH 5.6 (Dermatological Target)');
      setBatchMetalsDraft('< 0.01 ppm (Pb/As Clear)');
      setBatchMicrobialDraft('< 10 CFU/g (Pass)');
    }
    setShowBatchForm(true);
  };

  const handleSaveBatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = batchCodeDraft.trim().toUpperCase();
    if (!cleanCode || !onUpsertBatch) return;
    setBatchBusy(true);
    try {
      const payload: BatchPassport = {
        batchCode: cleanCode,
        coaNumber:
          batchCoaDraft.trim().toUpperCase() || `COA-PHY-${cleanCode.slice(-3)}`,
        title:
          batchTitleDraft.trim() || 'Phytomax Care Lab Certificate of Analysis',
        productName: batchProductDraft.trim() || `SkinAid Batch #${cleanCode}`,
        origin: batchOriginDraft.trim() || 'Bharatpur-16, Chitwan, Nepal',
        formulatedBy: 'Phytomax Care Pvt. Ltd. (Third Eye Group)',
        activeComplex:
          batchComplexDraft.trim() || 'Standardized Herbal Complex',
        labStatus: batchStatusDraft.trim() || 'Verified · Heavy-Metal Passed',
        validUntil: batchValidDraft.trim() || 'Nov 2028',
        activeAssay: batchAssayDraft.trim() || 'Botanical Assay Passed',
        phBalance: batchPhDraft.trim() || 'pH 5.6',
        heavyMetals: batchMetalsDraft.trim() || '< 0.01 ppm',
        microbialCount: batchMicrobialDraft.trim() || '< 10 CFU/g',
        hplcPeaks:
          batchList.find((b) => b.batchCode === cleanCode)?.hplcPeaks ||
          activeCoa.hplcPeaks,
      };
      const res = await onUpsertBatch(payload);
      if (res.ok) {
        setSelectedBatchCode(cleanCode);
        setShowBatchForm(false);
        setExportNote(`Saved Batch COA #${cleanCode} to live CareNest registry.`);
        setTimeout(() => setExportNote(null), 3500);
      } else {
        setExportNote(res.error || 'Could not save batch COA.');
      }
    } finally {
      setBatchBusy(false);
    }
  };

  const totalRevenueNpr =
    1850000 +
    orders.reduce(
      (acc, o) => acc + (o.id.startsWith('CN-41') ? 0 : o.totalNpr),
      0
    );

  const affiliateAttributedOrders = orders.filter((o) =>
    Boolean(o.affiliateCodeUsed)
  );
  const totalPayableCommissionsNpr = affiliates.reduce(
    (sum, a) => sum + a.payableCommissionNpr,
    0
  );
  const lowStockCount = products.filter(
    (p) => p.stockUnits > 0 && p.stockUnits <= 15
  ).length;
  const outOfStockCount = products.filter((p) => p.stockUnits <= 0).length;
  const stockAlertCount = lowStockCount + outOfStockCount;
  const displayedInventoryProducts =
    inventoryFilter === 'low_out'
      ? products.filter((p) => p.stockUnits <= 15)
      : products;
  const pendingVerificationCount = orders.filter(
    (o) => o.paymentStatus === 'pending_verification'
  ).length;
  const pendingCodCount = orders.filter(
    (o) => o.paymentStatus === 'cod_pending'
  ).length;

  const filteredOrders = orders.filter((o) => {
    const matchesStatus =
      orderStatusFilter === 'All' || o.status === orderStatusFilter;
    const matchesPayment =
      orderPaymentFilter === 'All' || o.paymentStatus === orderPaymentFilter;
    const q = orderSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      o.id.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.city.toLowerCase().includes(q) ||
      (o.paymentTransactionId || '').toLowerCase().includes(q) ||
      o.paymentMethod.toLowerCase().includes(q) ||
      (o.affiliateCodeUsed || '').toLowerCase().includes(q);
    return matchesStatus && matchesPayment && matchesQuery;
  });

  const getAdminPaymentBadge = (ps: OrderPaymentStatus) => {
    switch (ps) {
      case 'verified':
        return {
          label: 'Payment Verified',
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        };
      case 'pending_verification':
        return {
          label: 'Pending Verification',
          cls: 'bg-amber-100 text-amber-900 border-amber-300',
        };
      case 'rejected':
        return {
          label: 'Mismatch Flagged',
          cls: 'bg-rose-100 text-[#9E1B24] border-rose-200',
        };
      case 'cod_collected':
        return {
          label: 'COD — Collected',
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        };
      case 'cod_pending':
      default:
        return {
          label: 'COD — Uncollected',
          cls: 'bg-slate-200 text-slate-800 border-slate-300',
        };
    }
  };

  const getReceivingAccountLabel = (order: Order) => {
    if (order.paymentReceivingId) return order.paymentReceivingId;
    if (order.paymentMethod === 'eSewa') return '9767216045 (Mithu Gautam Subedi)';
    if (order.paymentMethod === 'Khalti') return '9767216045 (Abhishek Subedi)';
    if (order.paymentMethod === 'Kumari Bank') return 'Kumari Bank Limited QR';
    return 'Doorstep Cash Courier';
  };

  const notifyOrderAction = (msg: string) => {
    setOrderActionNote(msg);
    setTimeout(() => setOrderActionNote(null), 4000);
  };

  const filteredAffiliates = affiliates.filter((a) => {
    const q = affiliateSearch.trim().toLowerCase();
    return (
      !q ||
      a.creatorPartnerId.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      a.handle.toLowerCase().includes(q) ||
      a.referralCode.toLowerCase().includes(q)
    );
  });

  const handleSettlePayout = (aff: AdminAffiliateAccount) => {
    if (aff.payableCommissionNpr <= 0) return;
    onSettleAffiliatePayout(aff.id);
    setAffiliateActionNote(
      `Disbursed NPR ${aff.payableCommissionNpr.toLocaleString()} via ${aff.payoutChannel} to ${aff.name} (${aff.creatorPartnerId}).`
    );
    setTimeout(() => setAffiliateActionNote(null), 3200);
  };

  const handleCopyPartnerCredentials = async (payload: {
    creatorPartnerId: string;
    referralCode: string;
    passcode?: string;
  }) => {
    const originBase =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'https://carenest.com.np';
    const text = `Skin AID by CareNest Creator Partner Access\nPartner ID: ${payload.creatorPartnerId}\nPasscode: ${payload.passcode || 'Issued at onboarding'}\nReferral Code: ${payload.referralCode}\nPrivate Login: ${originBase}/?portal=creator`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard fallback
    }
    setCopiedCredId(payload.creatorPartnerId);
    setTimeout(() => setCopiedCredId(null), 2200);
  };

  const handleInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCreatorName.trim() || !newCreatorCode.trim() || !newPartnerId.trim() || newCreatorPasscode.trim().length < 6) return;
    const cleanPartnerId = newPartnerId.trim().toUpperCase();
    const cleanCode = newCreatorCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const cleanPasscode = newCreatorPasscode.trim();
    const cleanHandle = newCreatorHandle.trim() || `@${cleanCode.toLowerCase()}`;

    onAddAffiliate({
      creatorPartnerId: cleanPartnerId,
      name: newCreatorName.trim(),
      email: newCreatorEmail.trim().toLowerCase(),
      phone: newCreatorPhone.trim(),
      handle: cleanHandle,
      referralCode: cleanCode,
      passcode: cleanPasscode,
      tierPct: newCreatorTier,
      payoutChannel: newCreatorWallet,
    });

    setIssuedPartnerCard({
      creatorPartnerId: cleanPartnerId,
      name: newCreatorName.trim(),
      referralCode: cleanCode,
      passcode: cleanPasscode,
      tierPct: newCreatorTier,
    });
    setAffiliateActionNote(
      `Issued Creator Partner ID ${cleanPartnerId} for ${newCreatorName.trim()} (${newCreatorTier}% max-capped tier).`
    );
    setNewPartnerId(`CN-CR-${Math.floor(1005 + Math.random() * 8900)}`);
    setNewCreatorName('');
    setNewCreatorEmail('');
    setNewCreatorPhone('+977 98');
    setNewCreatorHandle('');
    setNewCreatorCode('');
    setNewCreatorPasscode(`Care#${Math.floor(1000 + Math.random() * 8999)}`);
    setShowInviteForm(false);
    setTimeout(() => setAffiliateActionNote(null), 4000);
  };

  const handleExportOrdersCsv = () => {
    downloadCsvFile(
      'carenest-skinaid-orders.csv',
      [
        'OrderID',
        'Date',
        'Customer',
        'City',
        'DeliveryZone',
        'Channel',
        'PaymentMethod',
        'PaymentStatus',
        'TransactionID',
        'AffiliateCode',
        'SubtotalNPR',
        'DiscountNPR',
        'DeliveryFeeNPR',
        'TotalNPR',
        'Status',
      ],
      filteredOrders.map((o) => [
        o.id,
        o.date,
        o.customerName,
        o.city,
        o.deliveryZoneLabel || '',
        o.courierChannel,
        o.paymentMethod,
        getAdminPaymentBadge(o.paymentStatus).label,
        o.paymentTransactionId || '',
        o.affiliateCodeUsed || 'Direct',
        o.subtotalNpr,
        o.discountNpr,
        o.deliveryFeeNpr ?? 0,
        o.totalNpr,
        o.status,
      ])
    );
  };

  const handleExportAffiliatesCsv = () => {
    downloadCsvFile(
      'carenest-creator-affiliates.csv',
      [
        'PartnerID',
        'Creator',
        'Handle',
        'Code',
        'TierPct',
        'Orders',
        'GrossSalesNPR',
        'PayableNPR',
        'Wallet',
        'Status',
      ],
      filteredAffiliates.map((a) => [
        a.creatorPartnerId,
        a.name,
        a.handle,
        a.referralCode,
        a.tierPct,
        a.orders,
        a.grossSalesNpr,
        a.payableCommissionNpr,
        a.payoutChannel,
        a.status,
      ])
    );
  };

  const handleExportCogsCsv = () => {
    downloadCsvFile(
      'carenest-skinaid-cogs-margin.csv',
      [
        'ProductID',
        'ShortName',
        'Category',
        'BatchCode',
        'StockUnits',
        'RetailNPR',
        'CompareAtNPR',
        '3PMfgCostNPR',
        'AffiliateCommPct',
        'CreatorCommNPR',
        'NetMarginNPR',
        'NetMarginPct',
        'InventoryValueCostNPR',
      ],
      products.map((p) => {
        const mfgCost = p.manufacturerCostNpr ?? Math.round(p.priceNpr * 0.44);
        const commNpr = Math.round(p.priceNpr * (p.affiliateCommissionPct / 100));
        const netNpr = p.priceNpr - mfgCost - commNpr;
        const netPct =
          p.priceNpr > 0 ? Math.round((netNpr / p.priceNpr) * 1000) / 10 : 0;
        return [
          p.id,
          p.shortName,
          p.category,
          p.batchCode,
          p.stockUnits,
          p.priceNpr,
          p.compareAtNpr,
          mfgCost,
          p.affiliateCommissionPct,
          commNpr,
          netNpr,
          netPct,
          mfgCost * p.stockUnits,
        ];
      })
    );
    notifyProductAction(
      'Exported SKU unit economics, COGS & margin CSV for CareNest accounting.'
    );
  };

  const handleExportLabCoa = () => {
    const content = [
      `CARENEST x PHYTOMAX CARE LAB COA — ${activeCoa.coaNumber}`,
      `Batch Code: ${activeCoa.batchCode}`,
      `Product: ${activeCoa.productName}`,
      `Facility: ${activeCoa.origin}`,
      `Active Assay: ${activeCoa.activeAssay}`,
      `pH Profile: ${activeCoa.phBalance}`,
      `Heavy Metals: ${activeCoa.heavyMetals}`,
      `Microbial Count: ${activeCoa.microbialCount}`,
      `Status: ${activeCoa.labStatus} (Valid until ${activeCoa.validUntil})`,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCoa.coaNumber}-${activeCoa.batchCode}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportNote(`Exported ${activeCoa.coaNumber} SkinAid assay sheet.`);
    setTimeout(() => setExportNote(null), 2600);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F7F6F2] flex flex-col lg:flex-row">
      {/* Dark Enterprise Admin Sidebar */}
      <aside className="lg:w-64 shrink-0 bg-[#12141C] text-white flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/10">
        <div className="p-4 sm:p-5 space-y-5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1">
            <p className="text-[11px] font-medium text-emerald-300">
              CareNest Platform Operations
            </p>
            <p className="font-semibold text-sm text-white">
              Skin AID Admin Console
            </p>
            <p className="text-[11px] text-white/60">
              3P Mfg: Phytomax Care Pvt. Ltd. · Chitwan
            </p>
          </div>

          <nav
            aria-label="Admin operations modules"
            className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar pb-1 lg:pb-0"
          >
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#9E1B24] text-white'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-5 border-t border-white/10 text-xs text-white/65 space-y-1.5">
          <p className="font-semibold text-white">Lead Creator Sync</p>
          <p className="font-mono text-emerald-300">
            {creatorProfile.referralCode} · {creatorProfile.orders} orders
          </p>
          <p>
            Payable Queue: NPR {totalPayableCommissionsNpr.toLocaleString()}
          </p>
        </div>
      </aside>

      {/* Main Enterprise Canvas */}
      <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-20 lg:pb-10 space-y-6">
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#12141C]/10 pb-4">
          <div>
            <p className="text-xs text-[#12141C]/55">
              Admin Operations /{' '}
              <span className="font-medium text-[#12141C]">
                {ADMIN_NAV.find((n) => n.id === section)?.label}
              </span>
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#12141C] mt-0.5">
              {ADMIN_NAV.find((n) => n.id === section)?.label}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#12141C]/70">
            <span>{orders.length} Orders</span>
            <span aria-hidden="true">·</span>
            <span>{affiliates.length} Creators</span>
            <span aria-hidden="true">·</span>
            <span>{products.length} Active SKUs</span>
            {onRefreshData && (
              <button
                type="button"
                onClick={async () => {
                  setIsRefreshing(true);
                  try {
                    await onRefreshData();
                  } finally {
                    setIsRefreshing(false);
                  }
                }}
                disabled={isRefreshing}
                className="ml-1 min-h-[34px] px-3 py-1 rounded-lg border border-[#12141C]/15 bg-white hover:border-[#153B24] text-[#153B24] font-sans font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                />
                <span>{isRefreshing ? 'Syncing...' : 'Sync Live'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 1. EXECUTIVE OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl bg-[#153B24] text-white p-5">
                <p className="text-xs text-white/75">Monthly SkinAid Revenue</p>
                <p className="font-mono text-2xl font-semibold tabular-nums mt-2">
                  NPR {(totalRevenueNpr / 1000000).toFixed(2)}M
                </p>
                <p className="text-xs text-emerald-300 mt-1.5">
                  +21.6% vs last month
                </p>
              </div>

              <div className="rounded-xl bg-white border border-[#12141C]/10 p-5">
                <p className="text-xs text-[#12141C]/60">
                  Live Orders in Fulfillment
                </p>
                <p className="font-mono text-2xl font-semibold text-[#12141C] tabular-nums mt-2">
                  {orders.length} Orders
                </p>
                <p className="text-xs text-[#12141C]/65 mt-1.5">
                  {orders.filter((o) => o.status !== 'Delivered').length} in lab
                  or transit
                </p>
              </div>

              <div className="rounded-xl bg-white border border-[#12141C]/10 p-5">
                <p className="text-xs text-[#12141C]/60">
                  Affiliate-Attributed Orders
                </p>
                <p className="font-mono text-2xl font-semibold text-[#12141C] tabular-nums mt-2">
                  {affiliateAttributedOrders.length} / {orders.length}
                </p>
                <p className="text-xs text-[#153B24] mt-1.5 font-medium">
                  NPR {totalPayableCommissionsNpr.toLocaleString()} payable
                </p>
              </div>

              <div className="rounded-xl bg-white border border-[#12141C]/10 p-5">
                <p className="text-xs text-[#12141C]/60">
                  Payment &amp; COD Reconciliation
                </p>
                <p className="font-mono text-2xl font-semibold text-[#9E1B24] tabular-nums mt-2">
                  {pendingVerificationCount} QR · {pendingCodCount} COD
                </p>
                <p className="text-xs text-[#12141C]/65 mt-1.5">
                  Awaiting Admin verify / COD collection
                </p>
              </div>
            </div>

            {stockAlertCount > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-[#9E1B24] shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-[#12141C]">
                      Chitwan Warehouse Stock Attention Needed
                    </p>
                    <p className="text-[#12141C]/75">
                      {outOfStockCount > 0 && (
                        <span className="font-semibold text-[#9E1B24]">
                          {outOfStockCount} SKU{outOfStockCount > 1 ? 's' : ''} Out of Stock
                        </span>
                      )}
                      {outOfStockCount > 0 && lowStockCount > 0 ? ' · ' : ''}
                      {lowStockCount > 0 && (
                        <span className="font-semibold text-amber-800">
                          {lowStockCount} SKU{lowStockCount > 1 ? 's' : ''} Low Stock (≤ 15 units)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSection('inventory');
                    setInventoryFilter('low_out');
                  }}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#9E1B24] hover:bg-[#82141C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Review Stock Alerts ({stockAlertCount})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Quick Operational Routing */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => setSection('orders')}
                className="text-left rounded-xl bg-white border border-[#12141C]/10 hover:border-[#12141C] p-5 transition-colors cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <PackageCheck className="w-5 h-5 text-[#153B24] mb-1.5" />
                  <p className="font-semibold text-sm text-[#12141C]">
                    Orders, Payment Verify &amp; COD
                  </p>
                  <p className="text-xs text-[#12141C]/60">
                    Verify eSewa/Khalti/Kumari Bank proofs, reconcile COD &amp; dispatch
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#12141C]/40 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setSection('affiliates')}
                className="text-left rounded-xl bg-white border border-[#12141C]/10 hover:border-[#12141C] p-5 transition-colors cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <Users className="w-5 h-5 text-[#9E1B24] mb-1.5" />
                  <p className="font-semibold text-sm text-[#12141C]">
                    Creator Affiliates
                  </p>
                  <p className="text-xs text-[#12141C]/60">
                    Approve creators, adjust tiers &amp; disburse payouts
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#12141C]/40 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => setSection('lab')}
                className="text-left rounded-xl bg-white border border-[#12141C]/10 hover:border-[#12141C] p-5 transition-colors cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <FlaskConical className="w-5 h-5 text-[#153B24] mb-1.5" />
                  <p className="font-semibold text-sm text-[#12141C]">
                    Lab Quality &amp; HPLC COA
                  </p>
                  <p className="text-xs text-[#12141C]/60">
                    Inspect SkinAid SPF &amp; Niacinamide batch assays
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#12141C]/40 shrink-0" />
              </button>
            </div>

            {/* Live Affiliate Leaderboard Table */}
            <div className="rounded-xl bg-white border border-[#12141C]/10 overflow-hidden">
              <div className="p-5 border-b border-[#12141C]/10 flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#12141C]">
                  Top Creator Affiliate Performance
                </h2>
                <button
                  type="button"
                  onClick={() => setSection('affiliates')}
                  className="text-xs font-semibold text-[#153B24] hover:underline cursor-pointer"
                >
                  Manage all creators
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                      <th className="py-3 px-4">Creator</th>
                      <th className="py-3 px-4">Referral Code</th>
                      <th className="py-3 px-4 text-right">Tier</th>
                      <th className="py-3 px-4 text-right">Orders</th>
                      <th className="py-3 px-4 text-right">Gross Sales</th>
                      <th className="py-3 px-4 text-right">Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#12141C]/8 text-xs sm:text-sm">
                    {affiliates.map((aff) => (
                      <tr key={aff.id} className="hover:bg-[#FAF8F5]/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#12141C]">
                            {aff.name}
                          </p>
                          <p className="text-xs text-[#12141C]/55">
                            {aff.handle}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-[#153B24]">
                          {aff.referralCode}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {aff.tierPct}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {aff.orders}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          NPR {aff.grossSalesNpr.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#9E1B24] tabular-nums">
                          NPR {aff.payableCommissionNpr.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 2. ORDERS, PAYMENT VERIFICATION & COD RECONCILIATION */}
        {section === 'orders' && (
          <div className="space-y-4">
            {orderActionNote && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
                {orderActionNote}
              </p>
            )}

            <div className="rounded-xl bg-white border border-[#12141C]/10 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#12141C]/10 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search #CN, customer, TXN ID, or code..."
                      className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] text-xs text-[#12141C] focus:outline-none focus:border-[#12141C]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        'All',
                        'Packing in Lab',
                        'Dispatched',
                        'Delivered',
                        'Cancelled',
                      ] as const
                    ).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setOrderStatusFilter(st)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                          orderStatusFilter === st
                            ? 'bg-[#12141C] text-white'
                            : 'bg-[#FAF8F5] text-[#12141C]/70 hover:text-[#12141C]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleExportOrdersCsv}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 hover:border-[#12141C] text-xs font-semibold text-[#12141C] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>

                {/* Payment Verification Filter Strip */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#12141C]/8">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#12141C]/50 mr-1">
                    Payment Filter:
                  </span>
                  {(
                    [
                      { id: 'All', label: 'All Payments' },
                      {
                        id: 'pending_verification',
                        label: `Pending Verification (${pendingVerificationCount})`,
                      },
                      { id: 'verified', label: 'Payment Verified' },
                      {
                        id: 'cod_pending',
                        label: `COD — Uncollected (${pendingCodCount})`,
                      },
                      { id: 'cod_collected', label: 'COD — Collected' },
                      { id: 'rejected', label: 'Mismatch Flagged' },
                    ] as const
                  ).map((pf) => (
                    <button
                      key={pf.id}
                      type="button"
                      onClick={() => setOrderPaymentFilter(pf.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                        orderPaymentFilter === pf.id
                          ? 'bg-[#153B24] text-white'
                          : 'bg-[#FAF8F5] text-[#12141C]/70 hover:text-[#12141C]'
                      }`}
                    >
                      {pf.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#12141C]/60">
                  No SkinAid orders match your search or filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                        <th className="py-3 px-4">Order</th>
                        <th className="py-3 px-4">Customer &amp; Items</th>
                        <th className="py-3 px-4">Payment Proof &amp; Status</th>
                        <th className="py-3 px-4">Affiliate / Offer</th>
                        <th className="py-3 px-4 text-right">Total</th>
                        <th className="py-3 px-4 text-right">Fulfillment &amp; Verify</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#12141C]/8 text-xs sm:text-sm">
                      {filteredOrders.map((order) => {
                        const payBadge = getAdminPaymentBadge(order.paymentStatus);
                        const receivingLabel = getReceivingAccountLabel(order);
                        const isPendingVerify =
                          order.paymentStatus === 'pending_verification';
                        const isRejected = order.paymentStatus === 'rejected';
                        const isCodUncollected =
                          order.paymentMethod === 'COD' &&
                          order.paymentStatus === 'cod_pending';
                        const isPaymentSettled =
                          order.paymentStatus === 'verified' ||
                          order.paymentStatus === 'cod_collected';

                        return (
                          <tr
                            key={order.id}
                            className="hover:bg-[#FAF8F5]/70 align-top"
                          >
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <p className="font-mono font-semibold text-[#12141C]">
                                #{order.id}
                              </p>
                              <p className="text-[11px] text-[#12141C]/55">
                                {order.date}
                              </p>
                              <p className="text-[11px] text-[#12141C]/55">
                                {order.phone}
                              </p>
                            </td>

                            <td className="py-3.5 px-4 max-w-xs">
                              <p className="font-semibold text-[#12141C]">
                                {order.customerName} ({order.city})
                              </p>
                              <p className="text-xs text-[#12141C]/60">
                                {order.courierChannel}
                              </p>
                              <p className="text-xs text-[#12141C]/80 mt-1">
                                {order.itemsSummary}
                              </p>
                            </td>

                            <td className="py-3.5 px-4 space-y-1.5 min-w-[230px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-xs text-[#12141C]">
                                  {order.paymentMethod}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${payBadge.cls}`}
                                >
                                  {payBadge.label}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#12141C]/65">
                                {receivingLabel}
                              </p>
                              {order.paymentTransactionId && (
                                <p className="font-mono text-[11px] font-semibold text-[#153B24]">
                                  TXN: {order.paymentTransactionId}
                                </p>
                              )}
                              {order.paymentRemarks && (
                                <p className="text-[11px] text-[#12141C]/60 italic">
                                  Note: {order.paymentRemarks}
                                </p>
                              )}
                              {order.paymentVerifiedAt && (
                                <p className="text-[10px] text-emerald-700 font-medium">
                                  Confirmed {order.paymentVerifiedAt}
                                </p>
                              )}
                              {order.paymentRejectionNote && (
                                <p className="text-[11px] text-[#9E1B24] font-medium">
                                  Mismatch: {order.paymentRejectionNote}
                                </p>
                              )}
                              {order.paymentReceiptUrl &&
                                SAFE_RECEIPT_RE.test(order.paymentReceiptUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => setViewingReceiptOrder(order)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-[#153B24]/25 text-[11px] font-semibold text-[#153B24] hover:bg-[#153B24] hover:text-white transition-colors cursor-pointer"
                                  >
                                    <FileImage className="w-3 h-3" />
                                    <span>View QR Receipt</span>
                                  </button>
                                )}

                              {rejectingOrderId === order.id && (
                                <div className="mt-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                                  <input
                                    type="text"
                                    value={rejectionNoteDraft}
                                    onChange={(e) =>
                                      setRejectionNoteDraft(e.target.value)
                                    }
                                    placeholder="Reason (e.g., TXN ID not found in 9767216045 statement)"
                                    className="w-full h-8 px-2.5 rounded border border-rose-300 bg-white text-[11px]"
                                  />
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onRejectOrderPayment(
                                          order.id,
                                          rejectionNoteDraft
                                        );
                                        setRejectingOrderId(null);
                                        setRejectionNoteDraft('');
                                        notifyOrderAction(
                                          `Flagged payment mismatch on #${order.id}.`
                                        );
                                      }}
                                      className="px-2.5 py-1 rounded bg-[#9E1B24] text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Confirm Reject
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingOrderId(null);
                                        setRejectionNoteDraft('');
                                      }}
                                      className="px-2 py-1 text-[11px] text-[#12141C]/65 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {order.affiliateCodeUsed ? (
                                <div className="space-y-0.5">
                                  <p className="font-mono text-xs font-semibold text-[#153B24]">
                                    {order.affiliateCodeUsed}
                                  </p>
                                  <p className="font-mono text-[11px] text-[#12141C]/75 tabular-nums">
                                    +NPR{' '}
                                    {(
                                      order.affiliateCommissionNpr || 0
                                    ).toLocaleString()}
                                  </p>
                                  <p
                                    className={`text-[10px] font-semibold ${
                                      order.commissionSettled
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                    }`}
                                  >
                                    {order.commissionSettled
                                      ? 'Commission Settled'
                                      : order.status === 'Delivered' &&
                                          !isPaymentSettled
                                        ? 'Awaiting Payment Verify'
                                        : !isPaymentSettled
                                          ? 'Needs Delivery & Payment'
                                          : 'Awaiting Delivery'}
                                  </p>
                                </div>
                              ) : order.promoCodeUsed ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-mono text-[11px] font-semibold text-[#153B24]">
                                    <Tag className="w-3 h-3" />
                                    {order.promoCodeUsed}
                                  </span>
                                  <p className="font-mono text-[11px] text-emerald-700 tabular-nums">
                                    {(order.promoDiscountNpr ?? order.discountNpr) > 0
                                      ? `-NPR ${(order.promoDiscountNpr ?? order.discountNpr).toLocaleString()}`
                                      : 'Free Delivery'}
                                  </p>
                                  {order.promoLabel && (
                                    <p className="text-[10px] text-[#12141C]/55">
                                      {order.promoLabel}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-[#12141C]/45">
                                  Direct
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                              <p className="font-semibold text-[#12141C]">
                                NPR {order.totalNpr.toLocaleString()}
                              </p>
                              {order.discountNpr > 0 && (
                                <p className="text-[10px] text-emerald-700">
                                  -NPR {order.discountNpr.toLocaleString()} disc
                                </p>
                              )}
                              {order.deliveryFeeNpr != null &&
                                order.deliveryFeeNpr > 0 && (
                                  <p className="text-[10px] text-[#12141C]/55">
                                    +NPR {order.deliveryFeeNpr} ship
                                  </p>
                                )}
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap space-y-2">
                              <select
                                aria-label={`Fulfillment stage for order ${order.id}`}
                                value={order.status}
                                onChange={(e) =>
                                  onUpdateOrderStatus(
                                    order.id,
                                    e.target.value as OrderStatus
                                  )
                                }
                                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer block ml-auto ${
                                  order.status === 'Delivered'
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : order.status === 'Dispatched'
                                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                                      : order.status === 'Cancelled'
                                        ? 'border-rose-300 bg-rose-50 text-[#9E1B24]'
                                        : 'border-[#12141C]/15 bg-[#FAF8F5] text-[#12141C]'
                                }`}
                              >
                                <option value="Packing in Lab">
                                  Packing in Lab
                                </option>
                                <option value="Dispatched">Dispatched</option>
                                <option value="Delivered">Delivered</option>
                                <option value="Cancelled">Cancelled</option>
                              </select>

                              <button
                                type="button"
                                onClick={() => setInvoiceOrder(order)}
                                className="px-2.5 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] text-[11px] font-semibold text-[#12141C] inline-flex items-center gap-1 ml-auto cursor-pointer"
                              >
                                <FileText className="w-3 h-3 text-[#153B24]" />
                                <span>Invoice</span>
                              </button>

                              {(isPendingVerify || isRejected) && (
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onVerifyOrderPayment(order.id);
                                      notifyOrderAction(
                                        `Verified ${order.paymentMethod} payment for #${order.id} (TXN ${order.paymentTransactionId || 'confirmed'}).`
                                      );
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#153B24] hover:bg-[#102E1C] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Verify Payment</span>
                                  </button>
                                  {isPendingVerify && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingOrderId(order.id);
                                        setRejectionNoteDraft('');
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border border-rose-300 text-[#9E1B24] hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <ShieldAlert className="w-3 h-3" />
                                      <span>Reject</span>
                                    </button>
                                  )}
                                </div>
                              )}

                              {isCodUncollected && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMarkCodCollected(order.id);
                                    notifyOrderAction(
                                      `Marked COD NPR ${order.totalNpr.toLocaleString()} collected for #${order.id}.`
                                    );
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#12141C] hover:bg-[#153B24] text-white text-[11px] font-semibold inline-flex items-center gap-1 ml-auto cursor-pointer"
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>Mark COD Collected</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. CREATOR AFFILIATES & ADMIN-ONLY PARTNER ID ISSUANCE */}
        {section === 'affiliates' && (
          <div className="space-y-4">
            {affiliateActionNote && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
                {affiliateActionNote}
              </p>
            )}

            {issuedPartnerCard && (
              <div className="rounded-xl bg-[#153B24] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-emerald-300 inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>New CareNest Creator Partner ID Issued</span>
                  </p>
                  <p className="text-sm font-semibold">
                    {issuedPartnerCard.name} ·{' '}
                    <span className="font-mono text-amber-300">
                      {issuedPartnerCard.creatorPartnerId}
                    </span>{' '}
                    · Passcode:{' '}
                    <span className="font-mono text-white">
                      {issuedPartnerCard.passcode}
                    </span>
                  </p>
                  <p className="text-xs text-white/75 font-mono">
                    Referral Code: {issuedPartnerCard.referralCode} · Tier:{' '}
                    {issuedPartnerCard.tierPct}% (Admin Set) · Login: /?portal=creator
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyPartnerCredentials(issuedPartnerCard)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white text-[#153B24] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCredId === issuedPartnerCard.creatorPartnerId ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied Credentials</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Login Details</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssuedPartnerCard(null)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {payoutRequests && payoutRequests.length > 0 && (
              <div className="rounded-xl bg-white border border-[#12141C]/10 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-[#12141C]/10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#12141C]">
                      Creator Withdrawal Approval Queue
                    </h2>
                    <p className="text-xs text-[#12141C]/60">
                      Approve eSewa/Khalti settlements with a transaction reference or reject to refund creator balance automatically.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900">
                    {payoutRequests.filter((p) => p.status === 'Queued').length} Queued
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                        <th className="py-2.5 px-4">Creator &amp; Partner ID</th>
                        <th className="py-2.5 px-4">Wallet &amp; Reference</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#12141C]/8 text-xs">
                      {[...payoutRequests]
                        .sort((a, b) =>
                          a.status === 'Queued' && b.status !== 'Queued'
                            ? -1
                            : b.status === 'Queued' && a.status !== 'Queued'
                              ? 1
                              : 0
                        )
                        .map((pr) => (
                          <tr key={pr.id} className="hover:bg-[#FAF8F5]/70">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-[#12141C]">
                                {pr.creatorName || pr.creatorPartnerId || 'Creator Partner'}
                              </p>
                              <p className="font-mono text-[11px] text-[#153B24]">
                                {pr.creatorPartnerId || 'Partner'} · {pr.date}
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-[#12141C]">
                                {pr.channel}
                                {pr.walletId ? ` · ${pr.walletId}` : ''}
                              </p>
                              <p className="font-mono text-[11px] text-[#12141C]/65">
                                Ref: {pr.reference}
                              </p>
                              {pr.adminNote && (
                                <p className="text-[11px] text-[#12141C]/60 italic">
                                  Note: {pr.adminNote}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-[#153B24] tabular-nums whitespace-nowrap">
                              NPR {pr.amountNpr.toLocaleString()}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                  pr.status === 'Paid'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : pr.status === 'Rejected'
                                      ? 'bg-rose-100 text-[#9E1B24]'
                                      : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {pr.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {pr.status === 'Queued' && onResolvePayout ? (
                                resolvingPayoutId === pr.id ? (
                                  <div className="inline-flex flex-col items-end gap-1.5 bg-[#FAF8F5] p-2 rounded-lg border border-[#12141C]/15">
                                    {payoutResolveAction === 'mark_paid' ? (
                                      <input
                                        type="text"
                                        value={payoutRefDraft}
                                        onChange={(e) => setPayoutRefDraft(e.target.value)}
                                        placeholder="TXN Reference (e.g. ESW-9921)"
                                        className="h-7 px-2 rounded border border-[#12141C]/20 bg-white font-mono text-[11px] w-44"
                                      />
                                    ) : (
                                      <input
                                        type="text"
                                        value={payoutNoteDraft}
                                        onChange={(e) => setPayoutNoteDraft(e.target.value)}
                                        placeholder="Rejection / refund reason"
                                        className="h-7 px-2 rounded border border-rose-300 bg-white text-[11px] w-44"
                                      />
                                    )}
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={payoutQueueBusyId === pr.id}
                                        onClick={async () => {
                                          setPayoutQueueBusyId(pr.id);
                                          try {
                                            const res = await onResolvePayout(pr.id, {
                                              action: payoutResolveAction,
                                              reference: payoutRefDraft.trim() || undefined,
                                              adminNote: payoutNoteDraft.trim() || undefined,
                                            });
                                            if (res.ok) {
                                              setAffiliateActionNote(
                                                payoutResolveAction === 'mark_paid'
                                                  ? `Marked payout NPR ${pr.amountNpr.toLocaleString()} Paid (${payoutRefDraft.trim() || pr.reference}).`
                                                  : `Rejected payout NPR ${pr.amountNpr.toLocaleString()} & refunded creator balance.`
                                              );
                                              setResolvingPayoutId(null);
                                            } else {
                                              setAffiliateActionNote(res.error || 'Could not update payout.');
                                            }
                                          } finally {
                                            setPayoutQueueBusyId(null);
                                          }
                                        }}
                                        className={`px-2.5 py-1 rounded text-[11px] font-semibold text-white cursor-pointer ${
                                          payoutResolveAction === 'mark_paid'
                                            ? 'bg-[#153B24]'
                                            : 'bg-[#9E1B24]'
                                        }`}
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setResolvingPayoutId(null)}
                                        className="px-2 py-1 text-[11px] text-[#12141C]/65 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResolvingPayoutId(pr.id);
                                        setPayoutResolveAction('mark_paid');
                                        setPayoutRefDraft(pr.reference);
                                        setPayoutNoteDraft('');
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-[#153B24] hover:bg-[#102E1C] text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      Mark Paid
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResolvingPayoutId(pr.id);
                                        setPayoutResolveAction('reject');
                                        setPayoutNoteDraft('');
                                      }}
                                      className="px-2.5 py-1 rounded-lg border border-rose-300 text-[#9E1B24] hover:bg-rose-50 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Reject &amp; Refund
                                    </button>
                                  </div>
                                )
                              ) : (
                                <span className="text-[11px] text-[#12141C]/50">
                                  {pr.paidAt || 'Completed'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-white border border-[#12141C]/10 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#12141C]/10 flex flex-wrap items-center justify-between gap-4">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={affiliateSearch}
                    onChange={(e) => setAffiliateSearch(e.target.value)}
                    placeholder="Search Partner ID, creator, or code..."
                    className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] text-xs text-[#12141C] focus:outline-none focus:border-[#12141C]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-xs font-mono text-[#12141C]/65 tabular-nums">
                    Payable: NPR {totalPayableCommissionsNpr.toLocaleString()}
                  </p>
                  <button
                    type="button"
                    onClick={handleExportAffiliatesCsv}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 hover:border-[#12141C] text-xs font-semibold text-[#12141C] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInviteForm((v) => !v)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#12141C] hover:bg-[#9E1B24] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>
                      {showInviteForm ? 'Close' : 'Issue Creator Partner ID'}
                    </span>
                  </button>
                </div>
              </div>

              {showInviteForm && (
                <form
                  onSubmit={handleInviteSubmit}
                  className="p-4 sm:p-5 bg-[#FAF8F5] border-b border-[#12141C]/10 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#153B24]">
                      Admin-Only Provisioning · Create Official Creator Partner ID &amp; Credentials
                    </p>
                    <span className="text-[11px] text-[#12141C]/60">
                      Self-signup is disabled for creators; only CareNest Admin can mint Partner IDs.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Creator Partner ID *
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          required
                          value={newPartnerId}
                          onChange={(e) => setNewPartnerId(e.target.value.toUpperCase())}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white font-mono text-xs uppercase font-semibold text-[#153B24]"
                        />
                        <button
                          type="button"
                          title="Generate new Partner ID"
                          onClick={() =>
                            setNewPartnerId(
                              `CN-CR-${Math.floor(1005 + Math.random() * 8900)}`
                            )
                          }
                          className="min-h-[38px] px-2.5 rounded-lg border border-[#12141C]/15 bg-white hover:border-[#153B24] cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#12141C]/70" />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Creator Legal Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={newCreatorName}
                        onChange={(e) => setNewCreatorName(e.target.value)}
                        placeholder="Sajana Gurung"
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Creator Email
                      </label>
                      <input
                        type="email"
                        value={newCreatorEmail}
                        onChange={(e) => setNewCreatorEmail(e.target.value)}
                        placeholder="sajana@creator.np"
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Nepal Mobile
                      </label>
                      <input
                        type="tel"
                        value={newCreatorPhone}
                        onChange={(e) => setNewCreatorPhone(e.target.value)}
                        placeholder="+977 98..."
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white font-mono text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Social Handle
                      </label>
                      <input
                        type="text"
                        value={newCreatorHandle}
                        onChange={(e) => setNewCreatorHandle(e.target.value)}
                        placeholder="@sajana.skin"
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Assigned Referral Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={newCreatorCode}
                        onChange={(e) => setNewCreatorCode(e.target.value)}
                        placeholder="SAJANA5"
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white font-mono text-xs uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                        Issued Passcode (Min 6 chars) *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={newCreatorPasscode}
                        onChange={(e) => setNewCreatorPasscode(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white font-mono text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                          Commission % (1–99%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min={1}
                            max={99}
                            step={0.5}
                            value={newCreatorTier}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              setNewCreatorTier(
                                Number.isFinite(raw)
                                  ? Math.min(99, Math.max(1, raw))
                                  : 1
                              );
                            }}
                            className="w-full min-h-[38px] pl-2.5 pr-6 py-1.5 rounded-lg border border-[#12141C]/15 bg-white font-mono text-xs font-semibold text-[#153B24]"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 font-mono text-xs text-[#12141C]/60">
                            %
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#12141C]/65 mb-1">
                          Wallet
                        </label>
                        <select
                          value={newCreatorWallet}
                          onChange={(e) =>
                            setNewCreatorWallet(e.target.value as 'eSewa' | 'Khalti')
                          }
                          className="w-full min-h-[38px] px-2 py-1.5 rounded-lg border border-[#12141C]/15 bg-white text-xs"
                        >
                          <option value="eSewa">eSewa</option>
                          <option value="Khalti">Khalti</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="min-h-[40px] px-5 py-2 rounded-lg bg-[#153B24] hover:bg-[#102E1C] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Issue Creator Partner ID &amp; Activate</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                      <th className="py-3 px-4">Partner ID</th>
                      <th className="py-3 px-4">Creator</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Tier</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Sales</th>
                      <th className="py-3 px-4 text-right">Payable</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#12141C]/8 text-xs sm:text-sm">
                    {filteredAffiliates.map((aff) => (
                      <tr key={aff.id} className="hover:bg-[#FAF8F5]/70">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <p className="font-mono font-semibold text-xs text-[#153B24]">
                            {aff.creatorPartnerId}
                          </p>
                          <p className="text-[10px] text-[#12141C]/50">
                            {aff.createdAt || 'CareNest Admin'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#12141C]">
                            {aff.name}
                          </p>
                          <p className="text-xs text-[#12141C]/55">
                            {aff.handle} · {aff.payoutChannel}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-semibold text-[#153B24]">
                          {aff.referralCode}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={99}
                              step={0.5}
                              aria-label={`Commission tier for ${aff.name}`}
                              value={aff.tierPct}
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                const val = Number.isFinite(raw)
                                  ? Math.min(99, Math.max(1, raw))
                                  : 1;
                                onChangeAffiliateTier(aff.id, val);
                              }}
                              className="w-16 min-h-[34px] px-2 py-1 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] text-right font-mono text-xs font-semibold text-[#153B24]"
                            />
                            <span className="font-mono text-xs text-[#12141C]/65">
                              %
                            </span>
                          </div>
                          {(() => {
                            const skuOverrideCount = commissionRules.filter(
                              (r) =>
                                r.creatorPartnerId.toUpperCase() ===
                                aff.creatorPartnerId.toUpperCase()
                            ).length;
                            if (skuOverrideCount === 0) return null;
                            return (
                              <p className="text-[10px] font-medium text-[#9E1B24] mt-1">
                                +{skuOverrideCount} SKU override
                                {skuOverrideCount === 1 ? '' : 's'}
                              </p>
                            );
                          })()}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              aff.status === 'Active'
                                ? 'text-emerald-700'
                                : aff.status === 'Suspended'
                                ? 'text-[#9E1B24]'
                                : 'text-amber-700'
                            }`}
                          >
                            {aff.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          NPR {aff.grossSalesNpr.toLocaleString()}
                          <span className="block text-[10px] text-[#12141C]/55">
                            {aff.orders} orders
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#9E1B24] tabular-nums whitespace-nowrap">
                          NPR {aff.payableCommissionNpr.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyPartnerCredentials(aff)}
                              title="Copy Creator Partner ID & Private Login"
                              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] text-xs font-medium text-[#12141C] inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedCredId === aff.creatorPartnerId ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>ID</span>
                            </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOverrideCreatorId(aff.creatorPartnerId);
                                  setOverrideFilterCreatorId(aff.creatorPartnerId);
                                  document
                                    .getElementById('creator-product-commissions-panel')
                                    ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                }}
                                title="Set product-specific commission overrides"
                                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] text-xs font-medium text-[#153B24] cursor-pointer"
                              >
                                SKU Rates
                              </button>
                            {aff.status === 'Pending Review' ? (
                              <button
                                type="button"
                                onClick={() => onApproveAffiliate(aff.id)}
                                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#153B24] hover:bg-[#102E1C] text-white text-xs font-semibold cursor-pointer"
                              >
                                Approve
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onToggleAffiliateStatus(aff.id)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#9E1B24] text-xs font-medium text-[#12141C]/75 hover:text-[#9E1B24] cursor-pointer"
                                >
                                  {aff.status === 'Suspended' ? 'Activate' : 'Suspend'}
                                </button>
                                <button
                                  type="button"
                                  disabled={aff.payableCommissionNpr <= 0}
                                  onClick={() => handleSettlePayout(aff)}
                                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#9E1B24] hover:bg-[#82141C] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {aff.payableCommissionNpr > 0
                                    ? `Pay`
                                    : 'Settled'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Per-Creator, Per-Product Commission Overrides Manager */}
            <div
              id="creator-product-commissions-panel"
              className="rounded-xl bg-white border border-[#12141C]/10 overflow-hidden"
            >
              <div className="p-4 sm:p-5 border-b border-[#12141C]/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#12141C]">
                    Product-Specific Creator Commission Overrides
                  </h2>
                  <p className="text-xs text-[#12141C]/60 mt-0.5">
                    Assign custom commission percentages (%) for specific creators on individual Skin AID SKUs. Precedence: Custom SKU Override % → Creator Tier % → Product Cap %.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-[#12141C]/10 text-[#153B24]">
                  {commissionRules.length} Active Override
                  {commissionRules.length === 1 ? '' : 's'}
                </span>
              </div>

              <form
                onSubmit={(e) => void handleSaveCommissionOverride(e)}
                className="p-4 sm:p-5 bg-[#FAF8F5] border-b border-[#12141C]/10 space-y-4"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-4 space-y-1">
                    <label
                      htmlFor="override-creator-select"
                      className="block text-[11px] font-semibold text-[#12141C]/70"
                    >
                      Creator Partner
                    </label>
                    <select
                      id="override-creator-select"
                      value={overrideCreatorId}
                      onChange={(e) => setOverrideCreatorId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                    >
                      {affiliates.map((aff) => (
                        <option
                          key={aff.creatorPartnerId}
                          value={aff.creatorPartnerId}
                        >
                          {aff.name} ({aff.creatorPartnerId} · {aff.referralCode} ·{' '}
                          {aff.tierPct}% Tier)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-4 space-y-1">
                    <label
                      htmlFor="override-product-select"
                      className="block text-[11px] font-semibold text-[#12141C]/70"
                    >
                      Skin AID Product / SKU
                    </label>
                    <select
                      id="override-product-select"
                      value={overrideProductId}
                      onChange={(e) => setOverrideProductId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#12141C]/15 bg-white text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                    >
                      {products.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.shortName} ({prod.batchCode} · Cap{' '}
                          {prod.affiliateCommissionPct}%)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 space-y-1">
                    <label
                      htmlFor="override-pct-input"
                      className="block text-[11px] font-semibold text-[#12141C]/70"
                    >
                      Custom Rate (0–99%)
                    </label>
                    <div className="relative">
                      <input
                        id="override-pct-input"
                        type="number"
                        min={0}
                        max={99}
                        step={0.5}
                        required
                        value={overridePctDraft}
                        onChange={(e) => setOverridePctDraft(e.target.value)}
                        className="w-full min-h-[40px] pl-3 pr-7 py-1.5 rounded-lg border border-[#12141C]/15 bg-white font-mono text-xs font-semibold text-[#153B24] focus:outline-none focus:border-[#153B24]"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-[#12141C]/55">
                        %
                      </span>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={overrideBusy || affiliates.length === 0 || products.length === 0}
                      className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#153B24] hover:bg-[#102E1C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {overrideBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Override</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {(() => {
                  const selCreator = affiliates.find(
                    (a) => a.creatorPartnerId === overrideCreatorId
                  );
                  const selProduct = products.find(
                    (p) => p.id === overrideProductId
                  );
                  if (!selCreator || !selProduct) return null;
                  const currentResolved = resolveCommissionRate({
                    creatorPartnerId: selCreator.creatorPartnerId,
                    creatorTierPct: selCreator.tierPct,
                    product: selProduct,
                    commissionRules,
                  });
                  const draftPct = Math.min(
                    99,
                    Math.max(0, Number(overridePctDraft) || 0)
                  );
                  const estUnitComm = Math.round(
                    selProduct.priceNpr * 0.9 * (draftPct / 100)
                  );
                  const exceedsCap =
                    selProduct.affiliateCommissionPct > 0 &&
                    draftPct > selProduct.affiliateCommissionPct;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#12141C]/70 pt-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          Current Active Rate:{' '}
                          <strong className="font-mono text-[#153B24]">
                            {currentResolved.effectivePct}%{' '}
                            {currentResolved.source === 'override'
                              ? '(Custom Override)'
                              : '(Creator Tier Default)'}
                          </strong>
                        </span>
                        <span>
                          Product Cap:{' '}
                          <strong className="font-mono">
                            {selProduct.affiliateCommissionPct}%
                          </strong>
                        </span>
                        <span>
                          Est. Commission/Unit:{' '}
                          <strong className="font-mono text-[#153B24]">
                            NPR {estUnitComm.toLocaleString()}
                          </strong>{' '}
                          (at 10% follower price)
                        </span>
                      </div>
                      {exceedsCap && (
                        <span className="font-medium text-amber-800">
                          Exceeds SKU Cap ({selProduct.affiliateCommissionPct}%) — explicit override takes priority
                        </span>
                      )}
                    </div>
                  );
                })()}

                {overrideError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-[#9E1B24] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                  >
                    {overrideError}
                  </p>
                )}
                {overrideNotice && (
                  <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    {overrideNotice}
                  </p>
                )}
              </form>

              <div className="p-4 sm:px-5 border-b border-[#12141C]/10 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#12141C]">
                  Configured Overrides
                </p>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="override-filter-creator"
                    className="text-[11px] text-[#12141C]/60"
                  >
                    Filter Creator:
                  </label>
                  <select
                    id="override-filter-creator"
                    value={overrideFilterCreatorId}
                    onChange={(e) => setOverrideFilterCreatorId(e.target.value)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] text-xs text-[#12141C]"
                  >
                    <option value="ALL">All Creators ({commissionRules.length})</option>
                    {affiliates.map((aff) => (
                      <option
                        key={aff.creatorPartnerId}
                        value={aff.creatorPartnerId}
                      >
                        {aff.name} ({aff.creatorPartnerId})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(() => {
                const visibleRules =
                  overrideFilterCreatorId === 'ALL'
                    ? commissionRules
                    : commissionRules.filter(
                        (r) =>
                          r.creatorPartnerId.toUpperCase() ===
                          overrideFilterCreatorId.toUpperCase()
                      );

                if (visibleRules.length === 0) {
                  return (
                    <div className="p-8 text-center text-xs text-[#12141C]/60">
                      No product-specific commission overrides configured yet. Orders resolve using each creator&apos;s default tier percentage.
                    </div>
                  );
                }

                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                          <th className="py-2.5 px-4">Creator Partner</th>
                          <th className="py-2.5 px-4">Product / SKU</th>
                          <th className="py-2.5 px-4 text-right">Creator Tier</th>
                          <th className="py-2.5 px-4 text-right">Product Cap</th>
                          <th className="py-2.5 px-4 text-right">Override Rate</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#12141C]/8 text-xs">
                        {visibleRules.map((rule) => {
                          const creator = affiliates.find(
                            (a) =>
                              a.creatorPartnerId.toUpperCase() ===
                              rule.creatorPartnerId.toUpperCase()
                          );
                          const prod = products.find((p) => p.id === rule.productId);
                          const productCap = prod?.affiliateCommissionPct ?? 0;
                          const aboveCap =
                            productCap > 0 && rule.commissionPct > productCap;
                          return (
                            <tr key={rule.id} className="hover:bg-[#FAF8F5]/70">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#12141C]">
                                  {creator?.name || rule.creatorPartnerId}
                                </p>
                                <p className="font-mono text-[11px] text-[#153B24]">
                                  {rule.creatorPartnerId}
                                  {creator?.referralCode
                                    ? ` · ${creator.referralCode}`
                                    : ''}
                                </p>
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#12141C]">
                                  {prod?.shortName || rule.productId}
                                </p>
                                <p className="font-mono text-[11px] text-[#12141C]/55">
                                  {prod ? `${prod.batchCode} · NPR ${prod.priceNpr.toLocaleString()}` : rule.productId}
                                </p>
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-[#12141C]/70 tabular-nums">
                                {creator ? `${creator.tierPct}%` : '—'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-[#12141C]/70 tabular-nums">
                                {prod ? `${productCap}%` : '—'}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <span className="font-mono font-semibold text-[#153B24] tabular-nums">
                                  {rule.commissionPct}%
                                </span>
                                {aboveCap && (
                                  <span className="block text-[10px] font-medium text-amber-700">
                                    Above SKU cap
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOverrideCreatorId(rule.creatorPartnerId);
                                      setOverrideProductId(rule.productId);
                                      setOverridePctDraft(String(rule.commissionPct));
                                      setOverrideError(null);
                                    }}
                                    className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] text-xs font-medium text-[#153B24] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deletingRuleId === rule.id}
                                    onClick={() =>
                                      void handleRemoveCommissionOverride(
                                        rule.creatorPartnerId,
                                        rule.productId,
                                        rule.id
                                      )
                                    }
                                    className="min-h-[32px] px-2.5 py-1 rounded-lg border border-rose-200 hover:border-[#9E1B24] hover:bg-rose-50 disabled:opacity-50 text-xs font-medium text-[#9E1B24] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {deletingRuleId === rule.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3 h-3" />
                                    )}
                                    <span>Remove</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* 4. INVENTORY & 3P MANUFACTURER UNIT ECONOMICS */}
        {section === 'inventory' && (
          <div className="space-y-6">
            {/* CareNest x Phytomax Care Pvt. Ltd. Unit Economics Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl bg-[#12141C] text-white p-4 space-y-1">
                <p className="text-[11px] text-emerald-300 font-medium">
                  3rd-Party Contract Manufacturer
                </p>
                <p className="font-display text-lg font-semibold">
                  Phytomax Care Pvt. Ltd.
                </p>
                <p className="text-[11px] text-white/65">
                  GMP Lab · Bharatpur-16, Chitwan
                </p>
              </div>
              <div className="rounded-xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] text-[#12141C]/60">
                  Total CareNest Warehouse Stock
                </p>
                <p className="font-mono text-xl font-semibold text-[#12141C] tabular-nums">
                  {products
                    .reduce((sum, p) => sum + p.stockUnits, 0)
                    .toLocaleString()}{' '}
                  units
                </p>
                <p className="text-[11px] text-[#153B24] font-medium">
                  Across {products.length} Skin AID SKUs
                </p>
              </div>
              <div className="rounded-xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] text-[#12141C]/60">
                  Admin Commission Range
                </p>
                <p className="font-mono text-xl font-semibold text-[#9E1B24] tabular-nums">
                  Up to 99% Max
                </p>
                <p className="text-[11px] text-[#12141C]/60">
                  Configurable per SKU &amp; creator
                </p>
              </div>
              <div className="rounded-xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] text-[#12141C]/60">
                  Avg. Net CareNest Margin (After Aff.)
                </p>
                <p className="font-mono text-xl font-semibold text-emerald-700 tabular-nums">
                  {Math.round(
                    products.reduce((sum, p) => {
                      const mfg = p.manufacturerCostNpr ?? Math.round(p.priceNpr * 0.44);
                      const maxComm = Math.round(p.priceNpr * 0.9 * (p.affiliateCommissionPct / 100));
                      const net = p.priceNpr * 0.9 - mfg - maxComm;
                      return sum + (net / (p.priceNpr * 0.9)) * 100;
                    }, 0) / Math.max(1, products.length)
                  )}
                  %
                </p>
                <p className="text-[11px] text-[#12141C]/60">
                  Net of 10% referral benefit &amp; 3P COGS
                </p>
              </div>
            </div>

            {/* SkinAid Stock & 3P Margin Table + Add Product & Pricing Control */}
            {productActionNote && (
              <div className="rounded-xl bg-[#153B24] text-white px-4 py-3 text-xs font-medium flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{productActionNote}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setProductActionNote(null)}
                  className="text-white/75 hover:text-white cursor-pointer"
                  aria-label="Dismiss product notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {productErrorNote && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 text-[#9E1B24] px-4 py-3 text-xs font-medium flex items-center justify-between gap-3"
              >
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{productErrorNote}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setProductErrorNote(null)}
                  className="text-[#9E1B24]/75 hover:text-[#9E1B24] cursor-pointer"
                  aria-label="Dismiss product error notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="rounded-xl bg-white border border-[#12141C]/10 overflow-hidden">
              <div className="p-5 border-b border-[#12141C]/10 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#12141C]">
                      CareNest Stock, Product Catalog &amp; Pricing Control
                    </h2>
                    <p className="text-xs text-[#12141C]/60">
                      Add new Skin AID SKUs, adjust Phytomax Care 3P wholesale cost, edit Retail &amp; Compare-At MRP live, and customize affiliate commission (0%–99%).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInventoryFilter('all')}
                      className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        inventoryFilter === 'all'
                          ? 'bg-[#12141C] text-white'
                          : 'bg-[#FAF8F5] border border-[#12141C]/15 text-[#12141C]/75 hover:text-[#12141C]'
                      }`}
                    >
                      All SKUs ({products.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setInventoryFilter('low_out')}
                      className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                        inventoryFilter === 'low_out'
                          ? 'bg-[#9E1B24] text-white'
                          : stockAlertCount > 0
                            ? 'bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100'
                            : 'bg-[#FAF8F5] border border-[#12141C]/15 text-[#12141C]/70'
                      }`}
                    >
                      <span>Low / Out of Stock ({stockAlertCount})</span>
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCogsCsv}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#12141C]/15 hover:border-[#153B24] bg-white text-xs font-semibold text-[#12141C] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#153B24]" />
                    <span>Export COGS &amp; Margin CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddProductForm((v) => !v)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#153B24] hover:bg-[#0F2C1B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {showAddProductForm ? (
                      <>
                        <X className="w-4 h-4" />
                        <span>Close Product Builder</span>
                      </>
                    ) : (
                      <>
                        <PackagePlus className="w-4 h-4" />
                        <span>+ Add New Skin AID Product</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {showAddProductForm && (
                <form
                  onSubmit={handleCreateProductSubmit}
                  className="p-5 bg-[#FAF8F5] border-b border-[#12141C]/10 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#12141C]">
                        Create New Skin AID SKU (Phytomax Care Mfg.)
                      </h3>
                      <p className="text-xs text-[#12141C]/60">
                        Published immediately to the CareNest Storefront, Cart, Shopper Portal, and Creator Affiliate Catalog.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 font-mono text-[11px] font-semibold">
                      Affiliate Comm: {Math.min(99, Math.max(0, newProdCommPct))}%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div className="lg:col-span-2 space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Full Product Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={newProdName}
                        onChange={(e) => setNewProdName(e.target.value)}
                        placeholder="e.g., SkinAid Bakuchiol Radiance Night Serum"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Short Catalog Title
                      </label>
                      <input
                        type="text"
                        value={newProdShortName}
                        onChange={(e) => setNewProdShortName(e.target.value)}
                        placeholder="Bakuchiol Night Serum"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Category
                      </label>
                      <select
                        value={newProdCategory}
                        onChange={(e) =>
                          setNewProdCategory(
                            e.target.value as Exclude<
                              ProductCategory,
                              'All Formulations'
                            >
                          )
                        }
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      >
                        <option value="Skin Care">Skin Care</option>
                        <option value="Sun Care">Sun Care</option>
                        <option value="Hair Care">Hair Care</option>
                        <option value="Bath & Spa">Bath &amp; Spa</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Net Volume / Weight
                      </label>
                      <input
                        type="text"
                        value={newProdVolume}
                        onChange={(e) => setNewProdVolume(e.target.value)}
                        placeholder="50 gm / 100 ml"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Phytomax Batch Code
                      </label>
                      <input
                        type="text"
                        value={newProdBatchCode}
                        onChange={(e) => setNewProdBatchCode(e.target.value)}
                        placeholder="SA-26-511"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 font-mono text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Formulation Type
                      </label>
                      <input
                        type="text"
                        value={newProdFormulation}
                        onChange={(e) => setNewProdFormulation(e.target.value)}
                        placeholder="Herbo-Ceramide Cream"
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Initial Warehouse Stock
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newProdStock}
                        onChange={(e) => setNewProdStock(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 font-mono text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                      />
                    </div>
                  </div>

                  {/* Pricing & Margin Economics Block */}
                  <div className="rounded-xl bg-white border border-[#12141C]/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#12141C]">
                        Pricing &amp; CareNest Unit Economics (NPR)
                      </p>
                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <span className="text-[#12141C]/65">
                          Est. Creator Payout ({Math.min(99, Math.max(0, newProdCommPct))}%):{' '}
                          <strong className="font-mono text-[#9E1B24]">
                            NPR {parsedNewComm.toLocaleString()}
                          </strong>
                        </span>
                        <span className="text-[#12141C]/65">
                          CareNest Net Profit:{' '}
                          <strong className="font-mono text-emerald-700">
                            NPR {parsedNewNetProfit.toLocaleString()} ({parsedNewMarginPct}%)
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#12141C]/75">
                          Phytomax 3P Cost (NPR) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={newProdMfgCost}
                          onChange={(e) => setNewProdMfgCost(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-[#FAF8F5] border border-[#12141C]/15 font-mono text-xs font-semibold text-[#12141C] focus:outline-none focus:border-[#153B24]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#12141C]/75">
                          Retail Selling Price (NPR) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={newProdPrice}
                          onChange={(e) => setNewProdPrice(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-[#FAF8F5] border border-[#153B24]/40 font-mono text-xs font-semibold text-[#153B24] focus:outline-none focus:border-[#153B24]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#12141C]/75">
                          Compare-At MRP (NPR)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={newProdCompareAt}
                          onChange={(e) => setNewProdCompareAt(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-[#FAF8F5] border border-[#12141C]/15 font-mono text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-[#12141C]/75">
                          Affiliate Comm. % (0–99%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min={0}
                            max={99}
                            step={0.5}
                            value={newProdCommPct}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              setNewProdCommPct(
                                Number.isFinite(raw)
                                  ? Math.min(99, Math.max(0, raw))
                                  : 0
                              );
                            }}
                            className="w-full min-h-[40px] pl-3 pr-8 rounded-lg bg-[#FAF8F5] border border-[#12141C]/15 font-mono text-xs font-semibold text-[#9E1B24] focus:outline-none focus:border-[#153B24]"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-[#12141C]/60">
                            %
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Packshot Image, Botanical Actives & Description */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Product Packshot Image
                      </label>
                      <div className="flex items-center gap-2.5">
                        <ResilientImage
                          src={
                            newProdImagePreset === 'custom'
                              ? newProdCustomImage || CARENEST_IMAGES.sunscreen
                              : newProdImagePreset
                          }
                          alt="Product preview"
                          fallbackTitle={newProdShortName || 'SkinAid'}
                          className="w-10 h-10 rounded-lg object-contain bg-white border border-[#12141C]/15 p-1 shrink-0"
                        />
                        <select
                          value={newProdImagePreset}
                          onChange={(e) => setNewProdImagePreset(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                        >
                          {PACKSHOT_PRESETS.map((preset) => (
                            <option key={preset.url} value={preset.url}>
                              {preset.label}
                            </option>
                          ))}
                          <option value="custom">Custom Image URL...</option>
                        </select>
                      </div>
                      {newProdImagePreset === 'custom' && (
                        <input
                          type="url"
                          value={newProdCustomImage}
                          onChange={(e) => setNewProdCustomImage(e.target.value)}
                          placeholder="https://... or /assets/skinaid/..."
                          className="mt-2 w-full min-h-[38px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                        />
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Key Metric Badge &amp; Subtitle
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newProdMetricStat}
                          onChange={(e) => setNewProdMetricStat(e.target.value)}
                          placeholder="e.g., 10% B3"
                          className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 font-mono text-xs text-[#12141C]"
                        />
                        <input
                          type="text"
                          value={newProdMetricLabel}
                          onChange={(e) => setNewProdMetricLabel(e.target.value)}
                          placeholder="Barrier Repair"
                          className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Botanical Actives (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={newProdIngredients}
                        onChange={(e) => setNewProdIngredients(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end">
                    <div className="md:col-span-2 space-y-1">
                      <label className="block text-[11px] font-semibold text-[#12141C]/75">
                        Formulation Description
                      </label>
                      <input
                        type="text"
                        value={newProdDescription}
                        onChange={(e) => setNewProdDescription(e.target.value)}
                        placeholder="Describe clinical & herbal benefits for Nepali shoppers..."
                        className="w-full min-h-[40px] px-3 rounded-lg bg-white border border-[#12141C]/15 text-xs text-[#12141C]"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#12141C] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newProdFeatured}
                          onChange={(e) => setNewProdFeatured(e.target.checked)}
                          className="rounded border-[#12141C]/30 text-[#153B24]"
                        />
                        <span>Feature on Storefront</span>
                      </label>
                      <button
                        type="submit"
                        className="min-h-[40px] px-5 py-2 rounded-xl bg-[#9E1B24] hover:bg-[#82141C] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Publish Product &amp; Pricing</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                      <th className="py-3 px-4">Formulation</th>
                      <th className="py-3 px-4">Batch #</th>
                      <th className="py-3 px-4 text-right">3P Cost</th>
                      <th className="py-3 px-4 text-right">Retail / MRP</th>
                      <th className="py-3 px-4 text-right">Comm. Cap</th>
                      <th className="py-3 px-4 text-right">Net Margin</th>
                      <th className="py-3 px-4 text-right">Stock Units</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#12141C]/8 text-xs sm:text-sm">
                    {displayedInventoryProducts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-8 px-4 text-center text-xs text-[#12141C]/60"
                        >
                          {products.length === 0
                            ? 'No Skin AID SKUs in the catalog yet. Click "+ Add New Skin AID Product" above to publish one.'
                            : 'All Skin AID SKUs have healthy warehouse stock (> 15 units).'}
                        </td>
                      </tr>
                    ) : null}
                    {displayedInventoryProducts.map((p) => {
                      const isEditing = editingProductId === p.id;
                      const isDeletingThisRow =
                        isDeletingProduct && deleteCandidateProduct?.id === p.id;
                      const mfgCost = isEditing
                        ? Math.max(0, Number(editMfgCost) || 0)
                        : p.manufacturerCostNpr ?? Math.round(p.priceNpr * 0.44);
                      const activePrice = isEditing
                        ? Math.max(1, Number(editPriceNpr) || p.priceNpr)
                        : p.priceNpr;
                      const activeCommPct = isEditing
                        ? Math.min(99, Math.max(0, editCommPct))
                        : Math.min(99, Math.max(0, p.affiliateCommissionPct));
                      const maxComm = Math.round(
                        activePrice * (activeCommPct / 100)
                      );
                      const netProfitNpr = Math.max(
                        0,
                        activePrice - mfgCost - maxComm
                      );

                      return (
                        <tr key={p.id} className="hover:bg-[#FAF8F5]/70">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <ResilientImage
                                src={p.image}
                                alt={p.name}
                                fallbackTitle={p.shortName}
                                className="w-9 h-9 rounded-lg object-contain bg-[#F3EFE9] p-1 shrink-0"
                              />
                              <div>
                                <p className="font-semibold text-[#12141C]">
                                  {p.shortName}
                                </p>
                                <p className="text-[11px] text-[#12141C]/55">
                                  {p.category} · {p.volume}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#12141C]/75">
                            {p.batchCode}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#12141C]/70 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                aria-label={`3P cost for ${p.shortName}`}
                                value={editMfgCost}
                                onChange={(e) => setEditMfgCost(e.target.value)}
                                className="w-24 min-h-[32px] px-2 rounded-lg border border-[#12141C]/20 bg-white text-right font-mono text-xs text-[#12141C]"
                              />
                            ) : (
                              `NPR ${mfgCost.toLocaleString()}`
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex flex-col items-end gap-1">
                                <input
                                  type="number"
                                  min={1}
                                  aria-label={`Retail selling price for ${p.shortName}`}
                                  value={editPriceNpr}
                                  onChange={(e) => setEditPriceNpr(e.target.value)}
                                  className="w-24 min-h-[32px] px-2 rounded-lg border border-[#153B24] bg-white text-right font-mono text-xs font-semibold text-[#153B24]"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  aria-label={`Compare-at MRP for ${p.shortName}`}
                                  value={editCompareAtNpr}
                                  onChange={(e) =>
                                    setEditCompareAtNpr(e.target.value)
                                  }
                                  placeholder="MRP"
                                  className="w-24 min-h-[28px] px-2 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] text-right font-mono text-[11px] text-[#12141C]/70"
                                />
                              </div>
                            ) : (
                              <div>
                                <p className="font-semibold text-[#12141C]">
                                  NPR {p.priceNpr.toLocaleString()}
                                </p>
                                {p.compareAtNpr > p.priceNpr && (
                                  <p className="text-[11px] text-[#12141C]/45 line-through">
                                    NPR {p.compareAtNpr.toLocaleString()}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={99}
                                step={0.5}
                                aria-label={`Affiliate commission percentage for ${p.shortName}`}
                                value={activeCommPct}
                                onChange={(e) => {
                                  const raw = Number(e.target.value);
                                  const val = Number.isFinite(raw)
                                    ? Math.min(
                                        99,
                                        Math.max(0, Math.round(raw * 10) / 10)
                                      )
                                    : 0;
                                  if (isEditing) {
                                    setEditCommPct(val);
                                  } else {
                                    onUpdateProductCommission(p.id, val);
                                  }
                                }}
                                className="w-16 min-h-[32px] px-2 py-1 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] text-right font-mono text-xs font-semibold text-[#153B24]"
                              />
                              <span className="font-mono text-xs text-[#12141C]/65">
                                %
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                            NPR {netProfitNpr.toLocaleString()}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                              p.stockUnits <= 0
                                ? 'text-[#9E1B24]'
                                : p.stockUnits <= 15
                                  ? 'text-amber-700'
                                  : 'text-[#12141C]'
                            }`}
                          >
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                aria-label={`Stock units for ${p.shortName}`}
                                value={editStockUnits}
                                onChange={(e) => setEditStockUnits(e.target.value)}
                                className="w-20 min-h-[32px] px-2 rounded-lg border border-[#153B24] bg-white text-right font-mono text-xs font-semibold text-[#12141C]"
                              />
                            ) : (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <span>{p.stockUnits} units</span>
                                {p.stockUnits <= 0 ? (
                                  <span className="font-sans text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-[#9E1B24]">
                                    Out of Stock
                                  </span>
                                ) : p.stockUnits <= 15 ? (
                                  <span className="font-sans text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                    Low Stock
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => saveEditPricing(p)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#153B24] hover:bg-[#0F2C1B] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>Save</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingProductId(null)}
                                  className="min-h-[34px] px-2 py-1 rounded-lg border border-[#12141C]/15 text-xs font-semibold text-[#12141C]/70 hover:text-[#12141C] cursor-pointer"
                                  aria-label={`Cancel editing ${p.shortName}`}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => beginEditPricing(p)}
                                  disabled={isDeletingProduct}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#153B24] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRestockProduct(p.id, -10)}
                                  disabled={isDeletingProduct}
                                  className="min-h-[34px] px-2 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#9E1B24] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-[#12141C] cursor-pointer"
                                  title="Deduct 10 stock units"
                                >
                                  -10
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRestockProduct(p.id, 50)}
                                  disabled={isDeletingProduct}
                                  className="min-h-[34px] px-2 py-1 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-[#12141C] cursor-pointer"
                                  title="Add 50 stock units"
                                >
                                  +50
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDeleteProductModal(p)}
                                  disabled={isDeletingProduct}
                                  aria-label={`Delete ${p.shortName} (${p.batchCode})`}
                                  title={`Delete ${p.shortName}`}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-rose-200 hover:border-[#9E1B24] hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#9E1B24] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {isDeletingThisRow ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {isDeletingThisRow ? 'Deleting...' : 'Delete'}
                                  </span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Botanical Supplier Cooperatives */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {BOTANICAL_SUPPLIERS.map((sup) => {
                const isExpanded = expandedSupplierId === sup.id;
                return (
                  <div
                    key={sup.id}
                    className="rounded-xl bg-white border border-[#12141C]/10 p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#12141C]/60 inline-flex items-center gap-1.5">
                          <Sprout className="w-3.5 h-3.5 text-emerald-700" />
                          <span>
                            {sup.region} · {sup.specialty}
                          </span>
                        </p>
                        <h3 className="font-display text-lg font-semibold text-[#12141C] mt-0.5">
                          {sup.name}
                        </h3>
                      </div>
                      <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>+{sup.wagePremiumPct}% Fair Trade</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg bg-[#FAF8F5] p-3">
                        <p className="text-xs text-[#12141C]/60">
                          Botanicals Supplied
                        </p>
                        <p className="font-mono text-lg font-semibold text-[#12141C] tabular-nums mt-0.5">
                          {sup.harvestedKg} kg
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#FAF8F5] p-3">
                        <p className="text-xs text-[#12141C]/60">
                          Direct Payout
                        </p>
                        <p className="font-mono text-lg font-semibold text-[#153B24] tabular-nums mt-0.5">
                          NPR {sup.directPayoutNpr.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSupplierId(isExpanded ? null : sup.id)
                      }
                      className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-[#12141C]/15 hover:border-[#153B24] text-xs font-semibold text-[#12141C] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <span>
                        {isExpanded
                          ? 'Hide Botanical Lot Ledger'
                          : 'View Botanical Lot Ledger'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    {isExpanded && (
                      <div className="border-t border-[#12141C]/10 pt-3 space-y-2">
                        {sup.ledgerEntries.map((entry) => (
                          <div
                            key={entry.lot}
                            className="flex items-center justify-between text-xs py-1.5 border-b border-[#12141C]/5 last:border-b-0"
                          >
                            <div>
                              <p className="font-mono font-semibold text-[#12141C]">
                                {entry.lot} · {entry.weightKg} kg
                              </p>
                              <p className="text-[#12141C]/55">
                                {entry.date} · {entry.channel}
                              </p>
                            </div>
                            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                              NPR {entry.payoutNpr.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 5. LAB QUALITY & HPLC COA */}
        {section === 'lab' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex flex-wrap gap-2">
                {batchList.map((b) => (
                  <button
                    key={b.batchCode}
                    type="button"
                    onClick={() => {
                      setSelectedBatchCode(b.batchCode);
                      setActivePeakIdx(0);
                    }}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-mono font-medium cursor-pointer transition-colors ${
                      selectedBatchCode === b.batchCode
                        ? 'bg-[#12141C] text-white'
                        : 'bg-white border border-[#12141C]/15 text-[#12141C] hover:border-[#12141C]'
                    }`}
                  >
                    Batch #{b.batchCode}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onUpsertBatch && (
                  <>
                    <button
                      type="button"
                      onClick={() => openBatchEditor(activeCoa)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#12141C]/15 bg-white hover:border-[#153B24] text-xs font-semibold text-[#12141C] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#153B24]" />
                      <span>Edit Active COA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openBatchEditor()}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#153B24] hover:bg-[#102E1C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ New Batch COA</span>
                    </button>
                  </>
                )}
                {onDeleteBatch && batchList.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onDeleteBatch(activeCoa.batchCode);
                      if (res.ok) {
                        const remaining = batchList.filter(
                          (b) => b.batchCode !== activeCoa.batchCode
                        );
                        if (remaining[0]) setSelectedBatchCode(remaining[0].batchCode);
                        setExportNote(`Deleted Batch #${activeCoa.batchCode}.`);
                      } else {
                        setExportNote(res.error || 'Could not delete batch.');
                      }
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-rose-300 text-[#9E1B24] hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportLabCoa}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E1B24] hover:bg-[#82141C] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Official Lab COA</span>
                </button>
              </div>
            </div>

            {showBatchForm && (
              <form
                onSubmit={handleSaveBatchSubmit}
                className="rounded-xl bg-white border border-[#153B24]/25 p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-semibold text-[#12141C]">
                    Publish / Update Chitwan Lab Batch COA Passport
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowBatchForm(false)}
                    className="text-xs text-[#12141C]/65 hover:text-[#9E1B24] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <input
                    type="text"
                    required
                    value={batchCodeDraft}
                    onChange={(e) => setBatchCodeDraft(e.target.value.toUpperCase())}
                    placeholder="Batch Code (e.g. SA-26-511)"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] font-mono uppercase"
                  />
                  <input
                    type="text"
                    required
                    value={batchCoaDraft}
                    onChange={(e) => setBatchCoaDraft(e.target.value.toUpperCase())}
                    placeholder="COA # (e.g. COA-PHY-511)"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5] font-mono uppercase"
                  />
                  <input
                    type="text"
                    required
                    value={batchProductDraft}
                    onChange={(e) => setBatchProductDraft(e.target.value)}
                    placeholder="Product Name"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5]"
                  />
                  <input
                    type="text"
                    value={batchValidDraft}
                    onChange={(e) => setBatchValidDraft(e.target.value)}
                    placeholder="Valid Until (e.g. Nov 2028)"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5]"
                  />
                  <input
                    type="text"
                    value={batchComplexDraft}
                    onChange={(e) => setBatchComplexDraft(e.target.value)}
                    placeholder="Active Complex"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5]"
                  />
                  <input
                    type="text"
                    value={batchAssayDraft}
                    onChange={(e) => setBatchAssayDraft(e.target.value)}
                    placeholder="HPLC Bio-Active Assay"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5]"
                  />
                  <input
                    type="text"
                    value={batchPhDraft}
                    onChange={(e) => setBatchPhDraft(e.target.value)}
                    placeholder="pH Profile (e.g. pH 5.6)"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5]"
                  />
                  <input
                    type="text"
                    value={batchMetalsDraft}
                    onChange={(e) => setBatchMetalsDraft(e.target.value)}
                    placeholder="Heavy Metals (< 0.01 ppm)"
                    className="h-9 px-3 rounded-lg border border-[#12141C]/15 bg-[#FAF8F5]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={batchBusy}
                    className="h-9 px-4 rounded-lg bg-[#153B24] hover:bg-[#102E1C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{batchBusy ? 'Saving...' : 'Save Batch COA Passport'}</span>
                  </button>
                </div>
              </form>
            )}

            {exportNote && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
                {exportNote}
              </p>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 rounded-xl bg-white border border-[#12141C]/10 p-6 space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#12141C]/10 pb-4">
                  <div>
                    <p className="text-xs font-mono text-[#12141C]/60">
                      Certificate #{activeCoa.coaNumber} · {activeCoa.origin}
                    </p>
                    <h2 className="font-display text-xl font-semibold text-[#12141C] mt-1">
                      {activeCoa.productName}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Passed</span>
                  </span>
                </div>

                <dl className="divide-y divide-[#12141C]/10 text-sm">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#12141C]/65">Bio-Active Assay</dt>
                    <dd className="font-mono font-semibold text-[#12141C] tabular-nums text-right">
                      {activeCoa.activeAssay}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#12141C]/65">pH Profile</dt>
                    <dd className="font-mono font-semibold text-[#12141C] tabular-nums text-right">
                      {activeCoa.phBalance}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#12141C]/65">Heavy Metals (Pb / As)</dt>
                    <dd className="font-mono font-semibold text-emerald-700 tabular-nums text-right">
                      {activeCoa.heavyMetals}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#12141C]/65">Microbial Count</dt>
                    <dd className="font-mono font-semibold text-[#12141C] tabular-nums text-right">
                      {activeCoa.microbialCount}
                    </dd>
                  </div>
                </dl>

                <div className="pt-2 border-t border-[#12141C]/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="space-y-1 text-xs text-[#12141C]/65">
                    <p className="font-semibold text-[#12141C]">
                      Packaging QR Label · #{activeCoa.batchCode}
                    </p>
                    <p>
                      Valid until {activeCoa.validUntil}. Scan links directly to CareNest Batch COA verification.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <BatchQrCode
                      value={`${typeof window !== 'undefined' ? window.location.origin : 'https://carenest.com.np'}/?batch=${encodeURIComponent(activeCoa.batchCode)}&coa=${encodeURIComponent(activeCoa.coaNumber)}`}
                      batchCode={activeCoa.batchCode}
                      size={112}
                      darkColor="#12141C"
                      showActions={false}
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 rounded-xl bg-white border border-[#12141C]/10 p-6 flex flex-col justify-between space-y-5">
                <div>
                  <p className="text-xs font-semibold text-[#12141C]/60">
                    HPLC Phyto-Active Spectrum
                  </p>
                  <p className="text-sm text-[#12141C] mt-1">
                    Click any retention peak to inspect SkinAid active compound
                    wavelength.
                  </p>
                </div>

                <div className="rounded-xl bg-[#FAF8F5] border border-[#12141C]/10 p-5">
                  <div className="h-44 flex items-end justify-around gap-3 border-b border-[#12141C]/15 pb-3">
                    {activeCoa.hplcPeaks.map((peak, index) => {
                      const isFocused = index === activePeakIdx;
                      return (
                        <button
                          key={peak.compound}
                          type="button"
                          onClick={() => setActivePeakIdx(index)}
                          className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
                        >
                          <span className="font-mono text-[11px] text-[#12141C]/70 mb-1.5 tabular-nums">
                            {peak.intensityPct}%
                          </span>
                          <div
                            style={{ height: `${peak.intensityPct}%` }}
                            className={`w-full max-w-[32px] rounded-t-md transition-colors ${
                              isFocused
                                ? 'bg-[#12141C]'
                                : 'bg-[#12141C]/25 group-hover:bg-[#12141C]/70'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-around pt-2 text-[11px] font-mono text-[#12141C]/60 tabular-nums">
                    {activeCoa.hplcPeaks.map((peak) => (
                      <span key={peak.compound}>{peak.retentionMin}m</span>
                    ))}
                  </div>
                </div>

                {activeCoa.hplcPeaks[activePeakIdx] && (
                  <div className="rounded-xl bg-[#12141C] text-white p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="text-white/65">Selected Peak Compound</p>
                      <p className="font-semibold text-sm mt-0.5">
                        {activeCoa.hplcPeaks[activePeakIdx].compound}
                      </p>
                    </div>
                    <div className="font-mono text-right tabular-nums">
                      <p>
                        Retention:{' '}
                        {activeCoa.hplcPeaks[activePeakIdx].retentionMin} min
                      </p>
                      <p className="text-amber-300">
                        UV {activeCoa.hplcPeaks[activePeakIdx].wavelengthNm} nm
                        · {activeCoa.hplcPeaks[activePeakIdx].intensityPct}%
                        peak
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 5. OFFERS, PROMO CODES & STOREWIDE DISCOUNT MANAGER */}
        {section === 'offers' && (
          <div className="space-y-6">
            {offerActionNote && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-[#153B24] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{offerActionNote}</span>
              </div>
            )}
            {offerErrorNote && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-medium text-[#9E1B24] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{offerErrorNote}</span>
              </div>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] font-medium text-[#12141C]/55">
                  Active Store Promos
                </p>
                <p className="font-mono text-2xl font-semibold text-[#153B24] tabular-nums">
                  {
                    promoOffers.filter(
                      (p) =>
                        p.active && !isPromoExpired(p) && !isPromoAtUsageLimit(p)
                    ).length
                  }{' '}
                  / {promoOffers.length}
                </p>
                <p className="text-[11px] text-[#12141C]/60">
                  Live storefront &amp; checkout codes
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] font-medium text-[#12141C]/55">
                  Total Promo Redemptions
                </p>
                <p className="font-mono text-2xl font-semibold text-[#12141C] tabular-nums">
                  {promoOffers
                    .reduce((sum, p) => sum + p.redemptionCount, 0)
                    .toLocaleString()}
                </p>
                <p className="text-[11px] text-[#12141C]/60">
                  Tracked across all checkouts
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] font-medium text-[#12141C]/55">
                  Total Offer Discounts Given
                </p>
                <p className="font-mono text-2xl font-semibold text-[#9E1B24] tabular-nums">
                  NPR{' '}
                  {promoOffers
                    .reduce((sum, p) => sum + p.totalDiscountGivenNpr, 0)
                    .toLocaleString()}
                </p>
                <p className="text-[11px] text-[#12141C]/60">
                  Promo savings &amp; shipping waivers
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-[#12141C]/10 p-4 space-y-1">
                <p className="text-[11px] font-medium text-[#12141C]/55">
                  Auto Cart Thresholds
                </p>
                <p className="font-mono text-lg font-semibold text-[#12141C] tabular-nums">
                  Gift NPR {offerSettings.freeGiftThresholdNpr.toLocaleString()}
                </p>
                <p className="text-[11px] text-[#12141C]/60">
                  Free Delivery NPR{' '}
                  {offerSettings.freeDeliveryThresholdNpr.toLocaleString()} (Fee NPR{' '}
                  {offerSettings.deliveryFeeNpr})
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Automatic Cart & Delivery Threshold Editor */}
              <form
                onSubmit={handleSaveOfferSettingsSubmit}
                className="lg:col-span-5 rounded-2xl bg-white border border-[#12141C]/10 p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#153B24] inline-flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5" />
                      <span>Automatic Cart &amp; Shipping Rules</span>
                    </p>
                    <h2 className="font-display text-xl font-semibold text-[#12141C] mt-0.5">
                      Thresholds &amp; Nepal Delivery
                    </h2>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="off-gift-thresh"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Free Gift Minimum Subtotal (NPR)
                    </label>
                    <input
                      id="off-gift-thresh"
                      type="number"
                      min={0}
                      value={freeGiftThresholdDraft}
                      onChange={(e) => setFreeGiftThresholdDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="off-gift-label"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Complimentary Gift Item Label
                    </label>
                    <input
                      id="off-gift-label"
                      type="text"
                      value={freeGiftLabelDraft}
                      onChange={(e) => setFreeGiftLabelDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="off-ship-thresh"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Free Delivery At (NPR)
                      </label>
                      <input
                        id="off-ship-thresh"
                        type="number"
                        min={0}
                        value={freeDeliveryThresholdDraft}
                        onChange={(e) =>
                          setFreeDeliveryThresholdDraft(e.target.value)
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="off-ship-fee"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Default Fallback Fee (NPR)
                      </label>
                      <input
                        id="off-ship-fee"
                        type="number"
                        min={0}
                        value={deliveryFeeDraft}
                        onChange={(e) => setDeliveryFeeDraft(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-sm"
                      />
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#12141C]/10 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label
                        htmlFor="off-zone-valley"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Valley Fee (NPR)
                      </label>
                      <input
                        id="off-zone-valley"
                        type="number"
                        min={0}
                        value={zoneValleyFeeDraft}
                        onChange={(e) => setZoneValleyFeeDraft(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="off-zone-regional"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Pokhara/Chitwan (NPR)
                      </label>
                      <input
                        id="off-zone-regional"
                        type="number"
                        min={0}
                        value={zoneRegionalFeeDraft}
                        onChange={(e) => setZoneRegionalFeeDraft(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="off-zone-outside"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Outside Valley (NPR)
                      </label>
                      <input
                        id="off-zone-outside"
                        type="number"
                        min={0}
                        value={zoneOutsideFeeDraft}
                        onChange={(e) => setZoneOutsideFeeDraft(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#153B24] hover:bg-[#102E1C] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Automatic Offer Rules</span>
                </button>
              </form>

              {/* Create / Edit Promo Campaign Form */}
              <form
                onSubmit={handleSavePromoSubmit}
                className="lg:col-span-7 rounded-2xl bg-white border border-[#12141C]/10 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9E1B24] inline-flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>
                        {editingOfferId
                          ? 'Edit Store Campaign Code'
                          : 'Create Campaign Promo Code'}
                      </span>
                    </p>
                    <h2 className="font-display text-xl font-semibold text-[#12141C] mt-0.5">
                      {editingOfferId
                        ? `Editing ${promoCodeDraft}`
                        : 'New Storewide / Festive Offer'}
                    </h2>
                  </div>
                  {editingOfferId && (
                    <button
                      type="button"
                      onClick={resetPromoForm}
                      className="text-xs font-semibold text-[#12141C]/65 hover:text-[#9E1B24] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel Edit</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label
                      htmlFor="prm-code"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Promo Code
                    </label>
                    <input
                      id="prm-code"
                      type="text"
                      required
                      value={promoCodeDraft}
                      onChange={(e) =>
                        setPromoCodeDraft(e.target.value.toUpperCase())
                      }
                      placeholder="e.g. CARENEST15"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono uppercase text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prm-title"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Campaign Name
                    </label>
                    <input
                      id="prm-title"
                      type="text"
                      required
                      value={promoTitleDraft}
                      onChange={(e) => setPromoTitleDraft(e.target.value)}
                      placeholder="e.g. Dashain Radiance Sale"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prm-type"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Discount Type
                    </label>
                    <select
                      id="prm-type"
                      value={promoTypeDraft}
                      onChange={(e) =>
                        setPromoTypeDraft(e.target.value as PromoDiscountType)
                      }
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    >
                      <option value="percentage">% Off Cart Subtotal</option>
                      <option value="flat_npr">Flat NPR Off</option>
                      <option value="free_shipping">Free Nepal Delivery</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="prm-value"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      {promoTypeDraft === 'percentage'
                        ? 'Discount % (1 - 99)'
                        : promoTypeDraft === 'flat_npr'
                          ? 'Flat Discount (NPR)'
                          : 'Delivery Waiver (Auto Free)'}
                    </label>
                    <input
                      id="prm-value"
                      type="number"
                      min={promoTypeDraft === 'free_shipping' ? 0 : 1}
                      max={promoTypeDraft === 'percentage' ? 99 : undefined}
                      disabled={promoTypeDraft === 'free_shipping'}
                      value={
                        promoTypeDraft === 'free_shipping' ? '0' : promoValueDraft
                      }
                      onChange={(e) => setPromoValueDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-sm disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prm-min"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Minimum Order Subtotal (NPR)
                    </label>
                    <input
                      id="prm-min"
                      type="number"
                      min={0}
                      value={promoMinSubtotalDraft}
                      onChange={(e) => setPromoMinSubtotalDraft(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="prm-limit"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Usage Limit
                      </label>
                      <input
                        id="prm-limit"
                        type="number"
                        min={1}
                        placeholder="Unlimited"
                        value={promoUsageLimitDraft}
                        onChange={(e) =>
                          setPromoUsageLimitDraft(e.target.value)
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="prm-exp"
                        className="block font-semibold text-[#12141C]/75 mb-1"
                      >
                        Expiry Date
                      </label>
                      <input
                        id="prm-exp"
                        type="date"
                        value={promoExpiresAtDraft}
                        onChange={(e) => setPromoExpiresAtDraft(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#12141C]">
                    <input
                      type="checkbox"
                      checked={promoActiveDraft}
                      onChange={(e) => setPromoActiveDraft(e.target.checked)}
                      className="w-4 h-4 accent-[#153B24]"
                    />
                    <span>Active immediately</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-[#12141C]">
                    <input
                      type="checkbox"
                      checked={promoBannerDraft}
                      onChange={(e) => setPromoBannerDraft(e.target.checked)}
                      className="w-4 h-4 accent-[#153B24]"
                    />
                    <span>Show in Storefront Announcement Banner</span>
                  </label>
                </div>

                {promoBannerDraft && (
                  <div className="text-xs">
                    <label
                      htmlFor="prm-banner-txt"
                      className="block font-semibold text-[#12141C]/75 mb-1"
                    >
                      Announcement Banner Message (Optional)
                    </label>
                    <input
                      id="prm-banner-txt"
                      type="text"
                      value={promoBannerTextDraft}
                      onChange={(e) => setPromoBannerTextDraft(e.target.value)}
                      placeholder="e.g. Festive Skin Care Offer: Use DASHAI20 for 20% Off orders NPR 1,500+"
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#9E1B24] hover:bg-[#82141C] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  {editingOfferId ? (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Campaign Changes</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Promo Campaign</span>
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Promo Campaigns Ledger */}
            <div className="rounded-2xl bg-white border border-[#12141C]/10 overflow-hidden">
              <div className="px-5 py-4 border-b border-[#12141C]/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#12141C]">
                    Campaign Promo Codes &amp; Live Redemptions
                  </h3>
                  <p className="text-xs text-[#12141C]/60">
                    Manage storewide codes independently from private Creator Partner referral links.
                  </p>
                </div>
                <span className="text-xs font-mono text-[#153B24]">
                  {promoOffers.length} Campaigns
                </span>
              </div>

              {promoOffers.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#12141C]/60">
                  No store promo campaigns yet. Create one above.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#12141C]/10 bg-[#FAF8F5] text-[11px] font-semibold text-[#12141C]/60 uppercase tracking-wider">
                        <th className="py-3 px-4">Promo Code</th>
                        <th className="py-3 px-4">Benefit &amp; Rules</th>
                        <th className="py-3 px-4">Schedule / Cap</th>
                        <th className="py-3 px-4 text-right">Redemptions</th>
                        <th className="py-3 px-4 text-right">Discounts Given</th>
                        <th className="py-3 px-4 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#12141C]/8 text-xs sm:text-sm">
                      {promoOffers.map((offer) => {
                        const expired = isPromoExpired(offer);
                        const maxed = isPromoAtUsageLimit(offer);
                        return (
                          <tr
                            key={offer.id}
                            className="hover:bg-[#FAF8F5]/70 align-middle"
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-[#153B24]/8 text-[#153B24] border border-[#153B24]/20">
                                  {offer.code}
                                </span>
                                {offer.showInBanner && offer.active && !expired && (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                                    Banner Live
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#12141C]/75 mt-1 font-medium">
                                {offer.title}
                              </p>
                            </td>

                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-[#12141C]">
                                {formatPromoBenefitLabel(offer)}
                              </p>
                              <p className="text-[11px] text-[#12141C]/60">
                                Min order NPR{' '}
                                {offer.minSubtotalNpr.toLocaleString()}
                              </p>
                            </td>

                            <td className="py-3.5 px-4 text-xs">
                              <p className="inline-flex items-center gap-1 text-[#12141C]/80 font-mono">
                                <Calendar className="w-3.5 h-3.5 text-[#153B24]" />
                                <span>{offer.expiresAt || 'No expiry'}</span>
                              </p>
                              {expired && (
                                <p className="text-[10px] font-semibold text-[#9E1B24]">
                                  Expired
                                </p>
                              )}
                              <p className="text-[11px] text-[#12141C]/55">
                                {offer.usageLimit
                                  ? `Limit: ${offer.redemptionCount}/${offer.usageLimit}`
                                  : 'Unlimited uses'}
                                {maxed ? ' (Maxed)' : ''}
                              </p>
                            </td>

                            <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#12141C] tabular-nums">
                              {offer.redemptionCount.toLocaleString()}
                            </td>

                            <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#153B24] tabular-nums">
                              NPR{' '}
                              {offer.totalDiscountGivenNpr.toLocaleString()}
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onUpdatePromoOffer(offer.id, {
                                      active: !offer.active,
                                    });
                                    notifyOfferAction(
                                      `${offer.code} is now ${!offer.active ? 'Active' : 'Paused'}.`
                                    );
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                    offer.active
                                      ? 'bg-emerald-50 border-emerald-200 text-[#153B24]'
                                      : 'bg-slate-100 border-slate-200 text-slate-700'
                                  }`}
                                >
                                  {offer.active ? 'Active' : 'Paused'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onUpdatePromoOffer(offer.id, {
                                      showInBanner: !offer.showInBanner,
                                    });
                                    notifyOfferAction(
                                      `Storefront banner ${!offer.showInBanner ? 'enabled' : 'disabled'} for ${offer.code}.`
                                    );
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                    offer.showInBanner
                                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                                      : 'bg-white border-[#12141C]/15 text-[#12141C]/65'
                                  }`}
                                >
                                  {offer.showInBanner ? 'Banner On' : 'Banner Off'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditPromo(offer)}
                                  aria-label={`Edit ${offer.code}`}
                                  className="p-1.5 rounded-lg border border-[#12141C]/15 text-[#12141C]/70 hover:text-[#153B24] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {confirmDeleteOfferId === offer.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onDeletePromoOffer(offer.id);
                                      setConfirmDeleteOfferId(null);
                                      notifyOfferAction(
                                        `Deleted promo code ${offer.code}.`
                                      );
                                    }}
                                    className="px-2 py-1 rounded-lg bg-[#9E1B24] text-white text-[10px] font-semibold cursor-pointer"
                                  >
                                    Confirm Delete
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteOfferId(offer.id)
                                    }
                                    aria-label={`Delete ${offer.code}`}
                                    className="p-1.5 rounded-lg border border-rose-200 text-[#9E1B24] hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* QR Receipt Lightbox */}
      {viewingReceiptOrder &&
        viewingReceiptOrder.paymentReceiptUrl &&
        SAFE_RECEIPT_RE.test(viewingReceiptOrder.paymentReceiptUrl) && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-lightbox-title"
            className="fixed inset-0 z-50 bg-[#12141C]/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white border border-[#12141C]/15 shadow-2xl overflow-hidden">
              <div className="bg-[#12141C] text-white px-5 py-3.5 flex items-center justify-between">
                <div>
                  <h3
                    id="receipt-lightbox-title"
                    className="font-semibold text-sm"
                  >
                    Payment Receipt · #{viewingReceiptOrder.id}
                  </h3>
                  <p className="text-[11px] font-mono text-emerald-300">
                    {viewingReceiptOrder.paymentMethod} · TXN:{' '}
                    {viewingReceiptOrder.paymentTransactionId || 'Recorded'} · NPR{' '}
                    {viewingReceiptOrder.totalNpr.toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingReceiptOrder(null)}
                  aria-label="Close receipt lightbox"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 bg-[#FAF8F5] flex flex-col items-center gap-3">
                <img
                  src={viewingReceiptOrder.paymentReceiptUrl}
                  alt={`Payment receipt for order ${viewingReceiptOrder.id}`}
                  className="max-h-[65vh] w-auto rounded-xl border border-[#12141C]/10 bg-white object-contain"
                />
                <p className="text-xs text-[#12141C]/70 text-center">
                  Submitted by {viewingReceiptOrder.customerName} ({viewingReceiptOrder.phone})
                </p>
              </div>
            </div>
          </div>
        )}

      {/* Confirm SKU Delete Modal */}
      {deleteCandidateProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-sku-modal-title"
          className="fixed inset-0 z-50 bg-[#12141C]/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#12141C]/15 shadow-2xl overflow-hidden">
            <div className="bg-[#FAF8F5] border-b border-[#12141C]/10 px-5 py-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-[#9E1B24] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="delete-sku-modal-title"
                    className="font-display text-base font-semibold text-[#12141C]"
                  >
                    Delete Product SKU?
                  </h3>
                  <p className="text-xs text-[#12141C]/65">
                    This will permanently remove the SKU from Inventory &amp; the Skin AID Storefront.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDeleteProductModal}
                disabled={isDeletingProduct}
                aria-label="Close delete confirmation"
                className="p-1.5 rounded-lg text-[#12141C]/50 hover:text-[#12141C] hover:bg-[#12141C]/5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#12141C]/10 p-3.5 flex items-center gap-3">
                <ResilientImage
                  src={deleteCandidateProduct.image}
                  alt={deleteCandidateProduct.name}
                  fallbackTitle={deleteCandidateProduct.shortName}
                  className="w-12 h-12 rounded-lg object-contain bg-white border border-[#12141C]/10 p-1 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-semibold text-sm text-[#12141C] truncate">
                    {deleteCandidateProduct.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-[#12141C]/70">
                    <span>Batch: {deleteCandidateProduct.batchCode}</span>
                    <span>SKU: {deleteCandidateProduct.id}</span>
                  </div>
                  <p className="text-[11px] text-[#12141C]/60">
                    NPR {deleteCandidateProduct.priceNpr.toLocaleString()} ·{' '}
                    {deleteCandidateProduct.stockUnits} units in stock
                  </p>
                </div>
              </div>

              {deleteProductError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-[#9E1B24] flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{deleteProductError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeDeleteProductModal}
                  disabled={isDeletingProduct}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#12141C]/15 bg-white hover:bg-[#FAF8F5] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#12141C] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDeleteProduct()}
                  disabled={isDeletingProduct}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#9E1B24] hover:bg-[#7F141B] disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isDeletingProduct ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Confirm Delete</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <OrderInvoiceModal
        order={invoiceOrder}
        onClose={() => setInvoiceOrder(null)}
      />
    </div>
  );
}

