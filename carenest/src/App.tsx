import { useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { CartDrawer } from './components/CartDrawer';
import { StorePortal } from './components/StorePortal';
import { ShopperPortal } from './components/ShopperPortal';
import { CreatorPortal } from './components/CreatorPortal';
import { AdminPortal } from './components/AdminPortal';
import { GeminiStudioDrawer } from './components/GeminiStudioDrawer';
import { AuthTabMode, ShopperAuthModal } from './components/ShopperAuthModal';
import { PrivatePortalGate } from './components/PrivatePortalGate';
import {
  buildCareNestWhatsAppMessage,
  WhatsAppHelpButton,
  WhatsAppInlineHelpLink,
} from './components/WhatsAppHelpButton';
import {
  BATCH_PASSPORTS,
  INITIAL_ADMIN_AFFILIATES,
  INITIAL_CREATOR_PROFILE,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_PROMO_OFFERS,
  INITIAL_REVIEWS,
  INITIAL_ROUTINE_STEPS,
  INITIAL_STORE_OFFER_SETTINGS,
} from './data/carenestData';
import {
  AdminAffiliateAccount,
  BatchPassport,
  CartItem,
  CreatorPayoutRecord,
  CreatorProductCommissionRule,
  CreatorProfile,
  Order,
  OrderPaymentStatus,
  OrderStatus,
  PaymentMethod,
  PortalView,
  Product,
  PromoOffer,
  Review,
  RoutineStep,
  ShopperProfile,
  StoreOfferSettings,
  StoreSubView,
} from './types';
import { calculateCartPricing } from './utils/pricing';
import { resolveNepalDeliveryZone } from './utils/nepalZones';
import { calculateOrderAffiliateCommission } from './utils/commission';

const ADMIN_TOKEN_KEY = 'carenest_admin_token_v1';
const CREATOR_TOKEN_KEY = 'carenest_creator_token_v1';

function isTokenUnexpired(rawToken: string): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2 || !parts[0]) return false;
  try {
    const b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as { exp?: number };
    return typeof parsed.exp === 'number' && parsed.exp > Date.now() + 5000;
  } catch {
    return false;
  }
}

export default function App() {
  const initialBatchParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
          .get('batch')
          ?.trim()
          .toUpperCase() || undefined
      : undefined;

  const initialPortalParam =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search)
          .get('portal')
          ?.trim()
          .toLowerCase() as PortalView | undefined)
      : undefined;

  const initialHash =
    typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';

  const resolvedInitialPortal: PortalView =
    initialPortalParam === 'creator' || initialHash === '#creator-login'
      ? 'creator'
      : initialPortalParam === 'admin' || initialHash === '#admin-login'
      ? 'admin'
      : initialPortalParam === 'shopper'
      ? 'shopper'
      : 'store';

  const [activePortal, setActivePortal] = useState<PortalView>(
    resolvedInitialPortal
  );
  const [storeSubView, setStoreSubView] = useState<StoreSubView>(
    initialBatchParam ? 'scan' : 'shop'
  );
  const [isBagOpen, setIsBagOpen] = useState(false);

  // Auth states & signed session tokens
  const [isShopperSignedIn, setIsShopperSignedIn] = useState(false);
  const [shopperAuthModalOpen, setShopperAuthModalOpen] = useState(false);
  const [shopperAuthMode, setShopperAuthMode] = useState<AuthTabMode>('signin');
  const [creatorToken, setCreatorToken] = useState<string>(() => {
    try {
      const tok = sessionStorage.getItem(CREATOR_TOKEN_KEY) || '';
      if (tok && !isTokenUnexpired(tok)) {
        sessionStorage.removeItem(CREATOR_TOKEN_KEY);
        return '';
      }
      return tok;
    } catch {
      return '';
    }
  });
  const [adminToken, setAdminToken] = useState<string>(() => {
    try {
      const tok = sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
      if (tok && !isTokenUnexpired(tok)) {
        sessionStorage.removeItem(ADMIN_TOKEN_KEY);
        return '';
      }
      return tok;
    } catch {
      return '';
    }
  });
  const [isCreatorAuthenticated, setIsCreatorAuthenticated] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(() => {
    try {
      const tok = sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
      return isTokenUnexpired(tok);
    } catch {
      return false;
    }
  });
  const [stealthLauncherOpen, setStealthLauncherOpen] = useState(false);

  const saveAdminToken = useCallback((tok: string) => {
    setAdminToken(tok);
    try {
      if (tok) sessionStorage.setItem(ADMIN_TOKEN_KEY, tok);
      else sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const saveCreatorToken = useCallback((tok: string) => {
    setCreatorToken(tok);
    try {
      if (tok) sessionStorage.setItem(CREATOR_TOKEN_KEY, tok);
      else sessionStorage.removeItem(CREATOR_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const adminHeaders = useCallback((): Record<string, string> => {
    return {
      'Content-Type': 'application/json',
      ...(adminToken
        ? {
            'x-carenest-admin-token': adminToken,
            Authorization: `Bearer ${adminToken}`,
          }
        : {}),
    };
  }, [adminToken]);

  const handleAdminUnauthorized = useCallback(
    (res: Response) => {
      if (res.status === 401) {
        saveAdminToken('');
        setIsAdminAuthenticated(false);
      }
    },
    [saveAdminToken]
  );

  useEffect(() => {
    if (!adminToken) return;
    if (!isTokenUnexpired(adminToken)) {
      saveAdminToken('');
      setIsAdminAuthenticated(false);
      return;
    }
    let cancelled = false;
    fetch('/api/auth/admin/verify', {
      headers: {
        'x-carenest-admin-token': adminToken,
        Authorization: `Bearer ${adminToken}`,
      },
    })
      .then((res) => {
        if (!cancelled && !res.ok) {
          saveAdminToken('');
          setIsAdminAuthenticated(false);
        }
      })
      .catch(() => {
        // Keep existing state if server is temporarily unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [adminToken, saveAdminToken]);

  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem('carenest_products_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Product[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_PRODUCTS;
  });
  const [cart, setCart] = useState<CartItem[]>(() =>
    products[0] ? [{ product: products[0], quantity: 1 }] : []
  );
  const [promoApplied, setPromoApplied] = useState(false);
  const [activePromoCode, setActivePromoCode] = useState<string>('');
  const [activeAffiliateCode, setActiveAffiliateCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const refParam = new URLSearchParams(window.location.search).get('ref');
      if (refParam && refParam.trim()) {
        return refParam.trim().toUpperCase();
      }
    }
    return '';
  });
  const [promoOffers, setPromoOffers] = useState<PromoOffer[]>(() => {
    try {
      const saved = localStorage.getItem('carenest_promos_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as PromoOffer[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_PROMO_OFFERS;
  });
  const [offerSettings, setOfferSettings] = useState<StoreOfferSettings>(() => {
    try {
      const saved = localStorage.getItem('carenest_offer_settings_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as StoreOfferSettings;
        if (parsed && typeof parsed.freeGiftThresholdNpr === 'number') {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_STORE_OFFER_SETTINGS;
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem('carenest_orders_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Array<
          Order & { paymentMethod?: string }
        >;
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((o) => {
            const rawMethod = o.paymentMethod;
            const normalizedMethod: PaymentMethod =
              rawMethod === 'eSewa' ||
              rawMethod === 'Khalti' ||
              rawMethod === 'Kumari Bank' ||
              rawMethod === 'COD'
                ? rawMethod
                : 'Kumari Bank';
            const normalizedStatus: OrderPaymentStatus = o.paymentStatus
              ? o.paymentStatus
              : normalizedMethod === 'COD'
                ? o.paymentCollected
                  ? 'cod_collected'
                  : 'cod_pending'
                : o.paymentCollected
                  ? 'verified'
                  : 'pending_verification';
            const settledByDefault =
              typeof o.commissionSettled === 'boolean'
                ? o.commissionSettled
                : o.status === 'Delivered' &&
                  (normalizedStatus === 'verified' ||
                    normalizedStatus === 'cod_collected');
            return {
              ...o,
              paymentMethod: normalizedMethod,
              paymentStatus: normalizedStatus,
              commissionSettled: settledByDefault,
            };
          });
        }
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_ORDERS;
  });
  const [sessionOrderIds, setSessionOrderIds] = useState<string[]>([]);
  const [routineSteps, setRoutineSteps] =
    useState<RoutineStep[]>(INITIAL_ROUTINE_STEPS);
  const [reviews, setReviews] = useState<Review[]>(INITIAL_REVIEWS);
  const [batches, setBatches] = useState<BatchPassport[]>(() =>
    Object.values(BATCH_PASSPORTS)
  );
  const [payoutRequests, setPayoutRequests] = useState<CreatorPayoutRecord[]>(
    []
  );
  const [creatorProfile, setCreatorProfile] = useState<CreatorProfile>(
    INITIAL_CREATOR_PROFILE
  );
  const [adminAffiliates, setAdminAffiliates] = useState<
    AdminAffiliateAccount[]
  >(() => {
    try {
      const saved = localStorage.getItem('carenest_affiliates_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as AdminAffiliateAccount[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_ADMIN_AFFILIATES;
  });
  const [commissionRules, setCommissionRules] = useState<
    CreatorProductCommissionRule[]
  >(() => {
    try {
      const saved = localStorage.getItem('carenest_commission_rules_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as CreatorProductCommissionRule[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [shopperProfile, setShopperProfile] = useState<ShopperProfile>({
    fullName: 'Aarohi Tuladhar',
    email: 'aarohi@carenest.np',
    phone: '+977 984-155-7720',
    city: 'Lalitpur',
    address: 'Sanepa Height, Lalitpur Ward 03',
    skinFocus: 'UV & Melasma Protection',
    preferredPayment: 'eSewa',
    memberSince: 'Oct 2026',
    emailVerified: true,
  });
  const [savedProductIds, setSavedProductIds] = useState<string[]>([
    'skinaid-tinted-sunscreen',
    'skinaid-repairing-toner',
    'skinaid-night-cream',
  ]);
  const [scannerBatchOverride, setScannerBatchOverride] = useState<
    string | undefined
  >(initialBatchParam);

  useEffect(() => {
    try {
      localStorage.setItem('carenest_orders_v1', JSON.stringify(orders));
    } catch {
      // ignore quota errors
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'carenest_affiliates_v1',
        JSON.stringify(adminAffiliates)
      );
    } catch {
      // ignore quota errors
    }
  }, [adminAffiliates]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'carenest_commission_rules_v1',
        JSON.stringify(commissionRules)
      );
    } catch {
      // ignore quota errors
    }
  }, [commissionRules]);

  useEffect(() => {
    try {
      localStorage.setItem('carenest_products_v1', JSON.stringify(products));
    } catch {
      // ignore quota errors
    }
  }, [products]);

  useEffect(() => {
    try {
      localStorage.setItem('carenest_promos_v1', JSON.stringify(promoOffers));
    } catch {
      // ignore quota errors
    }
  }, [promoOffers]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'carenest_offer_settings_v1',
        JSON.stringify(offerSettings)
      );
    } catch {
      // ignore quota errors
    }
  }, [offerSettings]);

  // Live server / Supabase synchronization so changes persist across all devices & restarts
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const syncFromServer = useCallback(async () => {
    try {
      const validCreatorTok = isTokenUnexpired(creatorToken) ? creatorToken : '';
      const validAdminTok = isTokenUnexpired(adminToken) ? adminToken : '';
      const payoutHeaders: Record<string, string> = {};
      if (activePortal === 'creator' && validCreatorTok) {
        payoutHeaders.Authorization = `Bearer ${validCreatorTok}`;
      } else if (validAdminTok) {
        payoutHeaders['x-carenest-admin-token'] = validAdminTok;
        payoutHeaders.Authorization = `Bearer ${validAdminTok}`;
      } else if (validCreatorTok) {
        payoutHeaders.Authorization = `Bearer ${validCreatorTok}`;
      }

      const [prodRes, ordRes, crRes, offRes, batchRes, revRes, ruleRes, payRes] =
        await Promise.allSettled([
          fetch('/api/products'),
          fetch('/api/orders'),
          fetch('/api/admin/creators'),
          fetch('/api/offers'),
          fetch('/api/batches'),
          fetch('/api/reviews'),
          fetch('/api/commission-rules'),
          Object.keys(payoutHeaders).length > 0
            ? fetch('/api/payouts', { headers: payoutHeaders })
            : Promise.resolve(new Response(null, { status: 401 })),
        ]);

      if (!isMountedRef.current) return;

      if (prodRes.status === 'fulfilled' && prodRes.value.ok) {
        const data = (await prodRes.value.json().catch(() => null)) as {
          products?: Product[];
        } | null;
        if (Array.isArray(data?.products)) {
          const syncedProducts = data.products;
          setProducts(syncedProducts);
          const validIds = new Set(syncedProducts.map((p) => p.id));
          setCart((prev) =>
            prev
              .filter((item) => validIds.has(item.product.id))
              .map((item) => {
                const latest = syncedProducts.find(
                  (p) => p.id === item.product.id
                );
                if (!latest) return item;
                return {
                  product: latest,
                  quantity:
                    latest.stockUnits > 0
                      ? Math.min(item.quantity, latest.stockUnits)
                      : item.quantity,
                };
              })
          );
          setSavedProductIds((prev) => prev.filter((id) => validIds.has(id)));
        }
      }

      if (ordRes.status === 'fulfilled' && ordRes.value.ok) {
        const data = (await ordRes.value.json().catch(() => null)) as {
          orders?: Order[];
        } | null;
        if (Array.isArray(data?.orders) && data.orders.length > 0) {
          setOrders(data.orders);
        }
      }

      if (crRes.status === 'fulfilled' && crRes.value.ok) {
        const data = (await crRes.value.json().catch(() => null)) as {
          affiliates?: AdminAffiliateAccount[];
        } | null;
        if (Array.isArray(data?.affiliates) && data.affiliates.length > 0) {
          setAdminAffiliates(data.affiliates);
        }
      }

      if (offRes.status === 'fulfilled' && offRes.value.ok) {
        const data = (await offRes.value.json().catch(() => null)) as {
          promos?: PromoOffer[];
          settings?: StoreOfferSettings;
        } | null;
        if (Array.isArray(data?.promos)) {
          setPromoOffers(data.promos);
        }
        if (
          data?.settings &&
          typeof data.settings.freeGiftThresholdNpr === 'number'
        ) {
          setOfferSettings(data.settings);
        }
      }

      if (batchRes.status === 'fulfilled' && batchRes.value.ok) {
        const data = (await batchRes.value.json().catch(() => null)) as {
          batches?: BatchPassport[];
        } | null;
        if (Array.isArray(data?.batches) && data.batches.length > 0) {
          setBatches(data.batches);
        }
      }

      if (revRes.status === 'fulfilled' && revRes.value.ok) {
        const data = (await revRes.value.json().catch(() => null)) as {
          reviews?: Review[];
        } | null;
        if (Array.isArray(data?.reviews) && data.reviews.length > 0) {
          setReviews(data.reviews);
        }
      }

      if (ruleRes.status === 'fulfilled' && ruleRes.value.ok) {
        const data = (await ruleRes.value.json().catch(() => null)) as {
          rules?: CreatorProductCommissionRule[];
        } | null;
        if (Array.isArray(data?.rules)) {
          setCommissionRules(data.rules);
        }
      }

      if (payRes.status === 'fulfilled' && payRes.value.ok) {
        const data = (await payRes.value.json().catch(() => null)) as {
          payouts?: CreatorPayoutRecord[];
        } | null;
        if (Array.isArray(data?.payouts)) {
          setPayoutRequests(data.payouts);
        }
      }
    } catch {
      // Offline/localStorage cache fallback continues seamlessly
    }
  }, [activePortal, adminToken, creatorToken]);

  useEffect(() => {
    void syncFromServer();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncFromServer();
      }
    };

    window.addEventListener('focus', syncFromServer);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const intervalId = window.setInterval(() => {
      void syncFromServer();
    }, 15000);

    return () => {
      window.removeEventListener('focus', syncFromServer);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(intervalId);
    };
  }, [syncFromServer]);

  useEffect(() => {
    if (
      activePortal === 'admin' ||
      activePortal === 'shopper' ||
      activePortal === 'creator'
    ) {
      void syncFromServer();
    }
  }, [activePortal, syncFromServer]);

  const handleSyncSingleOrder = useCallback((syncedOrder: Order) => {
    setOrders((prev) => {
      const exists = prev.some(
        (o) => o.id.toUpperCase() === syncedOrder.id.toUpperCase()
      );
      if (exists) {
        return prev.map((o) =>
          o.id.toUpperCase() === syncedOrder.id.toUpperCase() ? syncedOrder : o
        );
      }
      return [syncedOrder, ...prev];
    });
  }, []);

  // Stealth keyboard shortcuts (using e.code so Mac Option+Shift+C / Option+Shift+A also works) & hash/url listeners
  useEffect(() => {
    const syncPortalFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const portalQ = params.get('portal')?.trim().toLowerCase();
      const hash = window.location.hash.toLowerCase();
      if (portalQ === 'creator' || hash === '#creator-login') {
        setActivePortal('creator');
      } else if (portalQ === 'admin' || hash === '#admin-login') {
        setActivePortal('admin');
      } else if (portalQ === 'shopper') {
        setActivePortal('shopper');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.altKey &&
        e.shiftKey &&
        (e.code === 'KeyC' || e.key.toUpperCase() === 'C')
      ) {
        e.preventDefault();
        setActivePortal('creator');
      } else if (
        e.altKey &&
        e.shiftKey &&
        (e.code === 'KeyA' || e.key.toUpperCase() === 'A')
      ) {
        e.preventDefault();
        setActivePortal('admin');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('hashchange', syncPortalFromLocation);
    window.addEventListener('popstate', syncPortalFromLocation);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('hashchange', syncPortalFromLocation);
      window.removeEventListener('popstate', syncPortalFromLocation);
    };
  }, []);

  const normalizeLast10 = (phoneStr: string) =>
    phoneStr.replace(/\D/g, '').slice(-10);

  const shopperOwnOrders: Order[] = isShopperSignedIn
    ? orders.filter((o) => {
        if (sessionOrderIds.includes(o.id)) return true;
        if (
          o.customerEmail &&
          shopperProfile.email &&
          o.customerEmail.toLowerCase() === shopperProfile.email.toLowerCase()
        ) {
          return true;
        }
        const sp10 = normalizeLast10(shopperProfile.phone);
        const op10 = normalizeLast10(o.phone);
        return sp10.length >= 10 && op10 === sp10;
      })
    : orders.filter((o) => sessionOrderIds.includes(o.id));

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleAddToCart = (product: Product) => {
    const liveProduct = products.find((p) => p.id === product.id) || product;
    if (liveProduct.stockUnits <= 0) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === liveProduct.id);
      if (existing) {
        const nextQty = Math.min(liveProduct.stockUnits, existing.quantity + 1);
        return prev.map((item) =>
          item.product.id === liveProduct.id
            ? { ...item, product: liveProduct, quantity: nextQty }
            : item
        );
      }
      return [...prev, { product: liveProduct, quantity: 1 }];
    });
  };

  const handleAddBundleToCart = (productIds: string[]) => {
    setCart((prev) => {
      const next = [...prev];
      productIds.forEach((pid) => {
        const prod = products.find((p) => p.id === pid);
        if (!prod || prod.stockUnits <= 0) return;
        const idx = next.findIndex((item) => item.product.id === pid);
        if (idx >= 0) {
          next[idx] = {
            product: prod,
            quantity: Math.min(prod.stockUnits, next[idx].quantity + 1),
          };
        } else {
          next.push({ product: prod, quantity: 1 });
        }
      });
      return next;
    });
  };

  const handleToggleSaveProduct = (productId: string) => {
    setSavedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const handleReorderOrder = (order: Order) => {
    const summaryLower = order.itemsSummary.toLowerCase();
    const matched = products.filter(
      (p) =>
        p.stockUnits > 0 &&
        (summaryLower.includes(p.shortName.toLowerCase()) ||
          summaryLower.includes(p.name.toLowerCase()) ||
          (p.id === 'skinaid-tinted-sunscreen' && summaryLower.includes('sunscreen')) ||
          (p.id === 'skinaid-night-cream' && summaryLower.includes('night cream')) ||
          (p.id === 'skinaid-hydra-facial-kit' && summaryLower.includes('hydra facial')))
    );
    const toAdd =
      matched.length > 0
        ? matched.map((p) => p.id)
        : products.find((p) => p.stockUnits > 0)
          ? [products.find((p) => p.stockUnits > 0)!.id]
          : [];
    if (toAdd.length > 0) {
      handleAddBundleToCart(toAdd);
    }
  };

  const handleQuickBuy = (product: Product) => {
    const liveProduct = products.find((p) => p.id === product.id) || product;
    if (liveProduct.stockUnits <= 0) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === liveProduct.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === liveProduct.id
            ? {
                ...item,
                product: liveProduct,
                quantity: Math.min(liveProduct.stockUnits, Math.max(1, item.quantity)),
              }
            : item
        );
      }
      return [...prev, { product: liveProduct, quantity: 1 }];
    });
    setActivePortal('store');
    setStoreSubView('checkout');
    setIsBagOpen(false);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const liveProduct = products.find((p) => p.id === productId) || item.product;
          const rawNext = item.quantity + delta;
          const nextQty =
            delta > 0 && liveProduct.stockUnits > 0
              ? Math.min(liveProduct.stockUnits, rawNext)
              : rawNext;
          return { ...item, product: liveProduct, quantity: nextQty };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handlePlaceOrder = (payload: {
    customerName: string;
    phone: string;
    address: string;
    city: string;
    paymentMethod: PaymentMethod;
    paymentTransactionId?: string;
    paymentRemarks?: string;
    paymentReceiptUrl?: string;
    paymentReceivingId?: string;
    paymentSubmittedAt?: string;
    paymentGatewayMode?: 'Live' | 'Sandbox';
    deliveryZoneLabel?: string;
    affiliateCode?: string;
    promoCode?: string;
  }): Order => {
    const subtotalNpr = cart.reduce(
      (sum, item) => sum + item.product.priceNpr * item.quantity,
      0
    );

    const resolvedPromoCode = payload.promoCode ?? (activePromoCode || undefined);
    const resolvedAffiliateCode = payload.affiliateCode;

    const pricing = calculateCartPricing({
      subtotalNpr,
      activePromoCode: resolvedPromoCode,
      activeAffiliateCode: resolvedAffiliateCode,
      promoOffers,
      offerSettings,
      city: payload.city,
    });

    const discountNpr = pricing.discountNpr;
    const deliveryFeeNpr = pricing.deliveryFeeNpr;
    const totalNpr = pricing.totalNpr;

    const itemsSummary = cart
      .map((i) => `${i.quantity}x ${i.product.shortName}`)
      .join(' · ');

    const effectiveAffiliateCode =
      pricing.appliedType === 'affiliate' ? resolvedAffiliateCode : undefined;

    const orderLineItems = cart.map((i) => ({
      productId: i.product.id,
      quantity: i.quantity,
    }));

    const matchedAffiliate = effectiveAffiliateCode
      ? adminAffiliates.find(
          (a) => a.referralCode === effectiveAffiliateCode.toUpperCase()
        )
      : undefined;

    const commissionNpr = effectiveAffiliateCode
      ? calculateOrderAffiliateCommission({
          items: orderLineItems,
          products,
          subtotalNpr,
          totalNpr,
          creatorPartnerId:
            matchedAffiliate?.creatorPartnerId ||
            creatorProfile.creatorPartnerId,
          creatorTierPct:
            matchedAffiliate?.tierPct ?? creatorProfile.payoutTierPct,
          commissionRules,
        })
      : 0;

    const numericIds = orders
      .map((o) => Number(o.id.replace(/\D/g, '')))
      .filter((n) => Number.isFinite(n));
    const nextNum = Math.max(415, ...numericIds) + 1;
    const newOrderId = `CN-${nextNum}`;
    const zoneInfo = resolveNepalDeliveryZone(payload.city, offerSettings);
    const courierChannel = zoneInfo.courierChannel;
    const deliveryZoneLabel = payload.deliveryZoneLabel || zoneInfo.zoneLabel;

    const initialPaymentStatus: OrderPaymentStatus =
      payload.paymentMethod === 'COD' ? 'cod_pending' : 'pending_verification';

    const appliedPromo = pricing.appliedPromo;
    const promoSavingsRecorded = appliedPromo
      ? appliedPromo.discountType === 'free_shipping'
        ? pricing.baseDeliveryFeeNpr
        : discountNpr
      : 0;

    const newOrder: Order = {
      id: newOrderId,
      date: 'Nov 19, 2026',
      customerName: payload.customerName,
      customerEmail: isShopperSignedIn ? shopperProfile.email : undefined,
      phone: payload.phone,
      address: payload.address,
      city: payload.city,
      itemsSummary,
      items: orderLineItems,
      subtotalNpr,
      discountNpr,
      totalNpr,
      deliveryFeeNpr,
      deliveryZoneLabel,
      promoCodeUsed: appliedPromo ? appliedPromo.code : undefined,
      promoDiscountNpr: appliedPromo ? promoSavingsRecorded : undefined,
      promoLabel: appliedPromo ? pricing.discountLabel : undefined,
      affiliateCodeUsed: effectiveAffiliateCode,
      affiliateCommissionNpr: effectiveAffiliateCode
        ? commissionNpr
        : commissionNpr || undefined,
      commissionSettled: false,
      paymentMethod: payload.paymentMethod,
      paymentCollected: false,
      paymentStatus: initialPaymentStatus,
      paymentTransactionId: payload.paymentTransactionId,
      paymentRemarks: payload.paymentRemarks,
      paymentReceiptUrl: payload.paymentReceiptUrl,
      paymentReceivingId: payload.paymentReceivingId,
      paymentSubmittedAt: payload.paymentSubmittedAt,
      paymentGatewayMode: payload.paymentGatewayMode,
      status: 'Packing in Lab',
      courierChannel,
    };

    setOrders((prev) => [newOrder, ...prev]);
    setSessionOrderIds((prev) => [newOrderId, ...prev]);

    // Optimistically decrement stock units
    const qtyByProduct = new Map<string, number>();
    orderLineItems.forEach((li) => {
      qtyByProduct.set(
        li.productId,
        (qtyByProduct.get(li.productId) || 0) + li.quantity
      );
    });
    setProducts((prev) =>
      prev.map((p) => {
        const bought = qtyByProduct.get(p.id);
        return bought
          ? { ...p, stockUnits: Math.max(0, p.stockUnits - bought) }
          : p;
      })
    );

    if (appliedPromo) {
      setPromoOffers((prev) =>
        prev.map((p) =>
          p.id === appliedPromo.id
            ? {
                ...p,
                redemptionCount: p.redemptionCount + 1,
                totalDiscountGivenNpr:
                  p.totalDiscountGivenNpr + promoSavingsRecorded,
              }
            : p
        )
      );
      setActivePromoCode('');
    }

    if (effectiveAffiliateCode && commissionNpr > 0) {
      const normalizedCode = effectiveAffiliateCode.toUpperCase();
      if (normalizedCode === creatorProfile.referralCode.toUpperCase()) {
        setCreatorProfile((prev) => ({
          ...prev,
          orders: prev.orders + 1,
          commissionHistory: [
            {
              id: `comm-${Date.now()}`,
              orderId: newOrderId,
              date: 'Nov 19, 2026',
              productSummary: itemsSummary,
              orderTotalNpr: totalNpr,
              commissionNpr,
              status: 'Pending Delivery',
            },
            ...prev.commissionHistory,
          ],
        }));
      }

      setAdminAffiliates((prev) =>
        prev.map((aff) =>
          aff.referralCode.toUpperCase() === normalizedCode
            ? {
                ...aff,
                orders: aff.orders + 1,
                grossSalesNpr: aff.grossSalesNpr + totalNpr,
              }
            : aff
        )
      );
    }

    setCart([]);

    // Persist order to Supabase / Express backend & synchronize inventory
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: newOrder.id,
        date: newOrder.date,
        customerName: newOrder.customerName,
        customerEmail: newOrder.customerEmail,
        phone: newOrder.phone,
        address: newOrder.address,
        city: newOrder.city,
        itemsSummary: newOrder.itemsSummary,
        items: orderLineItems,
        subtotalNpr: newOrder.subtotalNpr,
        discountNpr: newOrder.discountNpr,
        totalNpr: newOrder.totalNpr,
        deliveryFeeNpr: newOrder.deliveryFeeNpr,
        deliveryZoneLabel: newOrder.deliveryZoneLabel,
        promoCodeUsed: newOrder.promoCodeUsed,
        promoDiscountNpr: newOrder.promoDiscountNpr,
        promoLabel: newOrder.promoLabel,
        affiliateCodeUsed: newOrder.affiliateCodeUsed,
        affiliateCommissionNpr: newOrder.affiliateCommissionNpr,
        paymentMethod: newOrder.paymentMethod,
        paymentTransactionId: newOrder.paymentTransactionId,
        paymentRemarks: newOrder.paymentRemarks,
        paymentReceiptUrl: newOrder.paymentReceiptUrl,
        paymentReceivingId: newOrder.paymentReceivingId,
        paymentSubmittedAt: newOrder.paymentSubmittedAt,
        paymentGatewayMode: newOrder.paymentGatewayMode,
        courierChannel: newOrder.courierChannel,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          void syncFromServer();
          return null;
        }
        return (await res.json()) as { order?: Order; products?: Product[] };
      })
      .then((data) => {
        if (Array.isArray(data?.products) && data.products.length > 0) {
          setProducts(data.products);
        }
        if (data?.order) {
          setOrders((prev) =>
            prev.map((o) => (o.id === newOrderId ? data.order! : o))
          );
          if (data.order.id !== newOrderId) {
            setSessionOrderIds((prev) =>
              prev.map((id) => (id === newOrderId ? data.order!.id : id))
            );
          }
          void syncFromServer();
        }
      })
      .catch(() => {});

    return newOrder;
  };

  const handleToggleRoutineStep = (stepId: string) => {
    setRoutineSteps((prev) =>
      prev.map((step) =>
        step.id === stepId ? { ...step, completed: !step.completed } : step
      )
    );
  };

  const handleAddRoutineStep = (payload: {
    title: string;
    productName: string;
    timeOfDay: 'Morning' | 'Midday' | 'Night';
    scheduledTime: string;
  }) => {
    setRoutineSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}`,
        title: payload.title,
        productName: payload.productName,
        timeOfDay: payload.timeOfDay,
        scheduledTime: payload.scheduledTime,
        completed: false,
      },
    ]);
  };

  const handleToggleHelpfulReview = (reviewId: string) => {
    setReviews((prev) =>
      prev.map((r) =>
        r.id === reviewId
          ? {
              ...r,
              helpfulVoted: !r.helpfulVoted,
              helpfulCount: r.helpfulVoted
                ? Math.max(0, r.helpfulCount - 1)
                : r.helpfulCount + 1,
            }
          : r
      )
    );
    fetch(`/api/reviews/${encodeURIComponent(reviewId)}/helpful`, {
      method: 'PATCH',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { review?: Review } | null) => {
        if (data?.review) {
          setReviews((prev) =>
            prev.map((r) => (r.id === reviewId ? data.review! : r))
          );
        }
      })
      .catch(() => {});
  };

  const handleAddReview = async (
    payload: Omit<Review, 'id' | 'date' | 'helpfulCount' | 'verified'> & {
      verifierPhone?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author: payload.author,
          location: payload.location,
          rating: payload.rating,
          productId: payload.productId,
          skinType: payload.skinType,
          verifiedOrderId: payload.verifiedOrderId,
          phone: payload.verifierPhone,
          email: isShopperSignedIn ? shopperProfile.email : undefined,
          comment: payload.comment,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        review?: Review;
        error?: string;
      } | null;
      if (!res.ok || !data?.review) {
        return {
          ok: false,
          error:
            data?.error ||
            'Only verified CareNest orders marked Delivered can publish a review.',
        };
      }
      setReviews((prev) => [data.review!, ...prev]);
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Unable to verify order right now. Please try again.',
      };
    }
  };

  const isOrderPaymentSettled = (ps: OrderPaymentStatus) =>
    ps === 'verified' || ps === 'cod_collected';

  const creditAffiliateSettlement = (order: Order) => {
    const comm = order.affiliateCommissionNpr || 0;
    const code = order.affiliateCodeUsed?.toUpperCase();
    if (!code || comm <= 0) return;

    if (code === creatorProfile.referralCode.toUpperCase()) {
      setCreatorProfile((prev) => ({
        ...prev,
        balanceNpr: prev.balanceNpr + comm,
        commissionHistory: prev.commissionHistory.map((entry) =>
          entry.orderId === order.id ? { ...entry, status: 'Settled' } : entry
        ),
      }));
    }

    setAdminAffiliates((prev) =>
      prev.map((aff) =>
        aff.referralCode.toUpperCase() === code
          ? { ...aff, payableCommissionNpr: aff.payableCommissionNpr + comm }
          : aff
      )
    );
  };

  const handleUpdateOrderStatus = (orderId: string, status: OrderStatus) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;

    const shouldSettleNow =
      !target.commissionSettled &&
      status === 'Delivered' &&
      isOrderPaymentSettled(target.paymentStatus);

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status,
              commissionSettled: shouldSettleNow ? true : o.commissionSettled,
            }
          : o
      )
    );

    if (shouldSettleNow) {
      creditAffiliateSettlement(target);
    }

    fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ status }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return res.ok ? res.json() : null;
      })
      .then((data: { order?: Order } | null) => {
        if (data?.order) {
          handleSyncSingleOrder(data.order);
          if (shouldSettleNow) void syncFromServer();
        }
      })
      .catch(() => {});
  };

  const formatVerificationTimestamp = () =>
    new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const handleVerifyOrderPayment = (orderId: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    const verifiedAt = formatVerificationTimestamp();
    const shouldSettleNow =
      !target.commissionSettled && target.status === 'Delivered';

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: 'verified',
              paymentCollected: true,
              paymentVerifiedAt: verifiedAt,
              paymentRejectionNote: undefined,
              commissionSettled: shouldSettleNow ? true : o.commissionSettled,
            }
          : o
      )
    );

    if (shouldSettleNow) {
      creditAffiliateSettlement(target);
    }

    fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ action: 'verify' }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return res.ok ? res.json() : null;
      })
      .then((data: { order?: Order } | null) => {
        if (data?.order) {
          handleSyncSingleOrder(data.order);
          if (shouldSettleNow) void syncFromServer();
        }
      })
      .catch(() => {});
  };

  const handleRejectOrderPayment = (orderId: string, note: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    const cleanNote =
      note.trim() ||
      'Payment reference mismatch — please verify your TXN ID with CareNest support.';
    const wasSettled = Boolean(target.commissionSettled);
    const comm = target.affiliateCommissionNpr || 0;
    const code = target.affiliateCodeUsed?.toUpperCase();

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: 'rejected',
              paymentCollected: false,
              paymentVerifiedAt: undefined,
              paymentRejectionNote: cleanNote,
              commissionSettled: false,
            }
          : o
      )
    );

    if (wasSettled && code && comm > 0) {
      if (code === creatorProfile.referralCode.toUpperCase()) {
        setCreatorProfile((prev) => ({
          ...prev,
          balanceNpr: Math.max(0, prev.balanceNpr - comm),
          commissionHistory: prev.commissionHistory.map((entry) =>
            entry.orderId === orderId
              ? { ...entry, status: 'Pending Delivery' }
              : entry
          ),
        }));
      }
      setAdminAffiliates((prev) =>
        prev.map((aff) =>
          aff.referralCode.toUpperCase() === code
            ? {
                ...aff,
                payableCommissionNpr: Math.max(
                  0,
                  aff.payableCommissionNpr - comm
                ),
              }
            : aff
        )
      );
    }

    fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ action: 'reject', note: cleanNote }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return res.ok ? res.json() : null;
      })
      .then((data: { order?: Order } | null) => {
        if (data?.order) {
          handleSyncSingleOrder(data.order);
          if (wasSettled) void syncFromServer();
        }
      })
      .catch(() => {});
  };

  const handleMarkCodCollected = (orderId: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    const collectedAt = formatVerificationTimestamp();
    const shouldSettleNow =
      !target.commissionSettled && target.status === 'Delivered';

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: 'cod_collected',
              paymentCollected: true,
              paymentVerifiedAt: collectedAt,
              commissionSettled: shouldSettleNow ? true : o.commissionSettled,
            }
          : o
      )
    );

    if (shouldSettleNow) {
      creditAffiliateSettlement(target);
    }

    fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ action: 'cod_collected' }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return res.ok ? res.json() : null;
      })
      .then((data: { order?: Order } | null) => {
        if (data?.order) {
          handleSyncSingleOrder(data.order);
          if (shouldSettleNow) void syncFromServer();
        }
      })
      .catch(() => {});
  };

  const handleApproveAffiliate = (affiliateId: string) => {
    const target = adminAffiliates.find((a) => a.id === affiliateId);
    setAdminAffiliates((prev) =>
      prev.map((aff) =>
        aff.id === affiliateId ? { ...aff, status: 'Active' } : aff
      )
    );
    if (target) {
      fetch(`/api/admin/creators/${encodeURIComponent(target.creatorPartnerId)}`, {
        method: 'PATCH',
        headers: adminHeaders(),
        body: JSON.stringify({ status: 'Active' }),
      })
        .then((res) => {
          handleAdminUnauthorized(res);
          return syncFromServer();
        })
        .catch(() => {});
    }
  };

  const handleToggleAffiliateStatus = (affiliateId: string) => {
    const target = adminAffiliates.find((a) => a.id === affiliateId);
    if (!target) return;
    const nextStatus = target.status === 'Suspended' ? 'Active' : 'Suspended';
    setAdminAffiliates((prev) =>
      prev.map((aff) =>
        aff.id === affiliateId ? { ...aff, status: nextStatus } : aff
      )
    );
    fetch(`/api/admin/creators/${encodeURIComponent(target.creatorPartnerId)}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ status: nextStatus }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return syncFromServer();
      })
      .catch(() => {});
  };

  const handleChangeAffiliateTier = (affiliateId: string, tierPct: number) => {
    const cappedPct = Math.min(99, Math.max(1, Math.round(tierPct * 10) / 10));
    const target = adminAffiliates.find((a) => a.id === affiliateId);
    setAdminAffiliates((prev) =>
      prev.map((aff) =>
        aff.id === affiliateId ? { ...aff, tierPct: cappedPct } : aff
      )
    );
    if (target && target.creatorPartnerId === creatorProfile.creatorPartnerId) {
      setCreatorProfile((prev) => ({ ...prev, payoutTierPct: cappedPct }));
    }
    if (target) {
      fetch(`/api/admin/creators/${encodeURIComponent(target.creatorPartnerId)}`, {
        method: 'PATCH',
        headers: adminHeaders(),
        body: JSON.stringify({ tierPct: cappedPct }),
      })
        .then((res) => {
          handleAdminUnauthorized(res);
          return syncFromServer();
        })
        .catch(() => {});
    }
  };

  const handleSettleAffiliatePayout = (affiliateId: string) => {
    const target = adminAffiliates.find((a) => a.id === affiliateId);
    if (!target || target.payableCommissionNpr <= 0) return;

    const settledAmount = target.payableCommissionNpr;
    setAdminAffiliates((prev) =>
      prev.map((aff) =>
        aff.id === affiliateId ? { ...aff, payableCommissionNpr: 0 } : aff
      )
    );

    if (target.creatorPartnerId === creatorProfile.creatorPartnerId) {
      const refPrefix = target.payoutChannel === 'eSewa' ? 'ESW' : 'KHL';
      const refCode = `${refPrefix}-${Math.floor(1000000 + Math.random() * 8999999)}`;
      setCreatorProfile((prev) => ({
        ...prev,
        balanceNpr: 0,
        payoutHistory: [
          {
            id: `pay-${Date.now()}`,
            date: 'Nov 18, 2026',
            channel: target.payoutChannel,
            amountNpr: settledAmount,
            reference: refCode,
            status: 'Paid',
          },
          ...prev.payoutHistory,
        ],
      }));
    }

    fetch(`/api/admin/creators/${encodeURIComponent(target.creatorPartnerId)}`, {
      method: 'PATCH',
      headers: adminHeaders(),
      body: JSON.stringify({ settlePayout: true }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return syncFromServer();
      })
      .catch(() => {});
  };

  const handleUpsertCommissionRule = async (payload: {
    creatorPartnerId: string;
    productId: string;
    commissionPct: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/commission-rules', {
        method: 'PUT',
        headers: adminHeaders(),
        body: JSON.stringify(payload),
      });
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        rules?: CreatorProductCommissionRule[];
        error?: string;
      } | null;
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error || 'Could not save commission override.',
        };
      }
      if (Array.isArray(data?.rules)) {
        setCommissionRules(data.rules);
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Network error saving override: ${err.message}`
            : 'Network error saving commission override.',
      };
    }
  };

  const handleDeleteCommissionRule = async (
    creatorPartnerId: string,
    productId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(
        `/api/admin/commission-rules/${encodeURIComponent(creatorPartnerId)}/${encodeURIComponent(productId)}`,
        {
          method: 'DELETE',
          headers: adminHeaders(),
        }
      );
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        rules?: CreatorProductCommissionRule[];
        error?: string;
      } | null;
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error || 'Could not remove commission override.',
        };
      }
      if (Array.isArray(data?.rules)) {
        setCommissionRules(data.rules);
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Network error removing override: ${err.message}`
            : 'Network error removing commission override.',
      };
    }
  };

  const persistProductsCatalog = (nextProducts: Product[]) => {
    fetch('/api/admin/products', {
      method: 'PUT',
      headers: adminHeaders(),
      body: JSON.stringify({ products: nextProducts }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return res.ok ? res.json() : null;
      })
      .then((data: { products?: Product[] } | null) => {
        if (Array.isArray(data?.products)) {
          setProducts(data.products);
        }
      })
      .catch(() => {});
  };

  const handleDeleteProduct = async (
    productId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}`,
        {
          method: 'DELETE',
          headers: adminHeaders(),
        }
      );
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        products?: Product[];
        error?: string;
      } | null;

      if (!res.ok) {
        return {
          ok: false,
          error: data?.error || 'Could not delete this SKU from the catalog.',
        };
      }

      const nextProducts = Array.isArray(data?.products)
        ? data.products
        : products.filter((p) => p.id !== productId);
      setProducts(nextProducts);
      setCart((prev) => prev.filter((item) => item.product.id !== productId));
      setSavedProductIds((prev) => prev.filter((id) => id !== productId));
      try {
        localStorage.setItem(
          'carenest_products_v1',
          JSON.stringify(nextProducts)
        );
      } catch {
        // ignore storage quota errors
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Network error deleting SKU: ${err.message}`
            : 'Network error deleting SKU. Please check your connection and retry.',
      };
    }
  };

  const handleRestockProduct = (productId: string, deltaUnits: number) => {
    const nextProducts = products.map((p) =>
      p.id === productId
        ? { ...p, stockUnits: Math.max(0, p.stockUnits + deltaUnits) }
        : p
    );
    setProducts(nextProducts);
    persistProductsCatalog(nextProducts);
  };

  const handleUpdateProductCommission = (productId: string, pct: number) => {
    const cappedPct = Math.min(99, Math.max(0, Math.round(pct * 10) / 10));
    const nextProducts = products.map((p) =>
      p.id === productId ? { ...p, affiliateCommissionPct: cappedPct } : p
    );
    setProducts(nextProducts);
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? {
              ...item,
              product: { ...item.product, affiliateCommissionPct: cappedPct },
            }
          : item
      )
    );
    persistProductsCatalog(nextProducts);
  };

  const handleUpdateProductPricing = (
    productId: string,
    pricing: {
      priceNpr: number;
      compareAtNpr: number;
      manufacturerCostNpr: number;
      affiliateCommissionPct?: number;
      stockUnits?: number;
    }
  ) => {
    const safePrice = Math.max(1, Math.round(pricing.priceNpr));
    const safeCompareAt = Math.max(safePrice, Math.round(pricing.compareAtNpr));
    const safeMfgCost = Math.max(0, Math.round(pricing.manufacturerCostNpr));
    const cappedPct =
      pricing.affiliateCommissionPct !== undefined
        ? Math.min(
            99,
            Math.max(0, Math.round(pricing.affiliateCommissionPct * 10) / 10)
          )
        : undefined;
    const safeStock =
      pricing.stockUnits !== undefined
        ? Math.max(0, Math.round(pricing.stockUnits))
        : undefined;

    const nextProducts = products.map((p) =>
      p.id === productId
        ? {
            ...p,
            priceNpr: safePrice,
            compareAtNpr: safeCompareAt,
            manufacturerCostNpr: safeMfgCost,
            affiliateCommissionPct:
              cappedPct !== undefined ? cappedPct : p.affiliateCommissionPct,
            stockUnits: safeStock !== undefined ? safeStock : p.stockUnits,
          }
        : p
    );
    setProducts(nextProducts);
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? {
              ...item,
              product: {
                ...item.product,
                priceNpr: safePrice,
                compareAtNpr: safeCompareAt,
                manufacturerCostNpr: safeMfgCost,
                affiliateCommissionPct:
                  cappedPct !== undefined
                    ? cappedPct
                    : item.product.affiliateCommissionPct,
                stockUnits:
                  safeStock !== undefined ? safeStock : item.product.stockUnits,
              },
            }
          : item
      )
    );
    persistProductsCatalog(nextProducts);
  };

  const handleAddProduct = (
    payload: Omit<Product, 'id' | 'rating' | 'reviewCount'> & { id?: string }
  ) => {
    const slug = payload.shortName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const safePrice = Math.max(1, Math.round(payload.priceNpr));
    const safeCompareAt = Math.max(safePrice, Math.round(payload.compareAtNpr));
    const safeMfgCost = Math.max(
      0,
      Math.round(payload.manufacturerCostNpr ?? Math.round(safePrice * 0.48))
    );
    const created: Product = {
      ...payload,
      id:
        payload.id ||
        `skinaid-${slug || 'sku'}-${Date.now().toString().slice(-4)}`,
      priceNpr: safePrice,
      compareAtNpr: safeCompareAt,
      manufacturerCostNpr: safeMfgCost,
      affiliateCommissionPct: Math.min(
        99,
        Math.max(0, Math.round(payload.affiliateCommissionPct * 10) / 10)
      ),
      stockUnits: Math.max(0, Math.round(payload.stockUnits)),
      rating: 5.0,
      reviewCount: 0,
      isPackshot: true,
    };
    const nextProducts = [created, ...products];
    setProducts(nextProducts);
    persistProductsCatalog(nextProducts);
  };

  const handleAddAffiliate = (payload: {
    creatorPartnerId: string;
    name: string;
    email: string;
    phone: string;
    handle: string;
    referralCode: string;
    passcode: string;
    tierPct: number;
    payoutChannel: 'eSewa' | 'Khalti';
  }) => {
    const cappedPct = Math.min(
      99,
      Math.max(1, Math.round(payload.tierPct * 10) / 10)
    );
    const newAff: AdminAffiliateAccount = {
      id: `aff-${Date.now()}`,
      creatorPartnerId: payload.creatorPartnerId,
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      handle: payload.handle,
      referralCode: payload.referralCode,
      passcode: payload.passcode,
      tierPct: cappedPct,
      clicks: 0,
      orders: 0,
      grossSalesNpr: 0,
      payableCommissionNpr: 0,
      payoutChannel: payload.payoutChannel,
      status: 'Active',
      createdAt: 'Nov 18, 2026',
      createdByAdmin: 'CareNest HQ Admin',
    };
    setAdminAffiliates((prev) => [newAff, ...prev]);

    fetch('/api/admin/creators', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({
        creatorPartnerId: payload.creatorPartnerId,
        name: payload.name,
        email: payload.email,
        phone: payload.phone,
        handle: payload.handle,
        referralCode: payload.referralCode,
        passcode: payload.passcode,
        tierPct: cappedPct,
        payoutChannel: payload.payoutChannel,
      }),
    })
      .then((res) => {
        handleAdminUnauthorized(res);
        return res.ok ? res.json() : null;
      })
      .then((data: { affiliate?: AdminAffiliateAccount } | null) => {
        if (data?.affiliate) {
          setAdminAffiliates((prev) =>
            prev.map((a) =>
              a.creatorPartnerId === payload.creatorPartnerId
                ? { ...data.affiliate!, passcode: payload.passcode }
                : a
            )
          );
        }
      })
      .catch(() => {});
  };

  const handleCreatePromoOffer = async (
    payload: Omit<
      PromoOffer,
      'id' | 'redemptionCount' | 'totalDiscountGivenNpr' | 'createdAt'
    >
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanCode = payload.code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (
      promoOffers.some((p) => p.code.toUpperCase() === cleanCode)
    ) {
      return { ok: false, error: `Promo code ${cleanCode} already exists.` };
    }

    const optimistic: PromoOffer = {
      ...payload,
      code: cleanCode,
      id: `promo-${cleanCode.toLowerCase()}-${Date.now().toString().slice(-4)}`,
      redemptionCount: 0,
      totalDiscountGivenNpr: 0,
      createdAt: 'Nov 19, 2026',
    };
    setPromoOffers((prev) => [optimistic, ...prev]);

    try {
      const res = await fetch('/api/admin/offers/promos', {
        method: 'POST',
        headers: adminHeaders(),
        body: JSON.stringify(payload),
      });
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        promo?: PromoOffer;
        error?: string;
      } | null;
      if (!res.ok) {
        setPromoOffers((prev) => prev.filter((p) => p.id !== optimistic.id));
        return {
          ok: false,
          error: data?.error || 'Could not create promo campaign.',
        };
      }
      if (data?.promo) {
        setPromoOffers((prev) =>
          prev.map((p) => (p.id === optimistic.id ? data.promo! : p))
        );
      }
      return { ok: true };
    } catch {
      return { ok: true };
    }
  };

  const handleUpdatePromoOffer = async (
    offerId: string,
    updates: Partial<PromoOffer>
  ) => {
    setPromoOffers((prev) =>
      prev.map((p) => (p.id === offerId ? { ...p, ...updates } : p))
    );
    try {
      const res = await fetch(
        `/api/admin/offers/promos/${encodeURIComponent(offerId)}`,
        {
          method: 'PATCH',
          headers: adminHeaders(),
          body: JSON.stringify(updates),
        }
      );
      handleAdminUnauthorized(res);
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          promo?: PromoOffer;
        } | null;
        if (data?.promo) {
          setPromoOffers((prev) =>
            prev.map((p) => (p.id === offerId ? data.promo! : p))
          );
        }
      }
    } catch {
      // keep optimistic local state
    }
  };

  const handleDeletePromoOffer = async (offerId: string) => {
    const target = promoOffers.find((p) => p.id === offerId);
    setPromoOffers((prev) => prev.filter((p) => p.id !== offerId));
    if (
      target &&
      activePromoCode.toUpperCase() === target.code.toUpperCase()
    ) {
      setActivePromoCode('');
    }
    try {
      const res = await fetch(
        `/api/admin/offers/promos/${encodeURIComponent(offerId)}`,
        {
          method: 'DELETE',
          headers: adminHeaders(),
        }
      );
      handleAdminUnauthorized(res);
    } catch {
      // keep optimistic delete
    }
  };

  const handleUpdateOfferSettings = async (
    nextSettings: StoreOfferSettings
  ) => {
    setOfferSettings(nextSettings);
    try {
      const res = await fetch('/api/admin/offers/settings', {
        method: 'PUT',
        headers: adminHeaders(),
        body: JSON.stringify(nextSettings),
      });
      handleAdminUnauthorized(res);
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          settings?: StoreOfferSettings;
        } | null;
        if (data?.settings) {
          setOfferSettings(data.settings);
        }
      }
    } catch {
      // keep optimistic local state
    }
  };

  const handleCustomerUpdateOrder = async (
    orderId: string,
    payload: {
      action: 'update_address' | 'cancel';
      phone: string;
      email?: string;
      address?: string;
      city?: string;
    }
  ): Promise<{ ok: boolean; error?: string; order?: Order }> => {
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}/customer-update`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        order?: Order;
        products?: Product[];
        error?: string;
      } | null;
      if (!res.ok || !data?.order) {
        return {
          ok: false,
          error: data?.error || 'Could not update order.',
        };
      }
      handleSyncSingleOrder(data.order);
      if (Array.isArray(data.products) && data.products.length > 0) {
        setProducts(data.products);
      }
      void syncFromServer();
      return { ok: true, order: data.order };
    } catch {
      return {
        ok: false,
        error: 'Network error while updating your order.',
      };
    }
  };

  const handleUpsertBatch = async (
    batch: BatchPassport
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/batches', {
        method: 'PUT',
        headers: adminHeaders(),
        body: JSON.stringify(batch),
      });
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        batches?: BatchPassport[];
        error?: string;
      } | null;
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error || 'Failed to save Batch COA.',
        };
      }
      if (Array.isArray(data?.batches)) {
        setBatches(data.batches);
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error saving Batch COA.' };
    }
  };

  const handleDeleteBatch = async (
    batchCode: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(
        `/api/admin/batches/${encodeURIComponent(batchCode)}`,
        {
          method: 'DELETE',
          headers: adminHeaders(),
        }
      );
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        batches?: BatchPassport[];
        error?: string;
      } | null;
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error || 'Failed to delete Batch COA.',
        };
      }
      if (Array.isArray(data?.batches)) {
        setBatches(data.batches);
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error deleting Batch COA.' };
    }
  };

  const handleCreatorRequestPayout = async (payload: {
    channel: 'eSewa' | 'Khalti';
    walletId: string;
    amountNpr: number;
  }): Promise<{ ok: boolean; error?: string; payout?: CreatorPayoutRecord }> => {
    try {
      const res = await fetch('/api/creator/payouts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(creatorToken
            ? { Authorization: `Bearer ${creatorToken}` }
            : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        payout?: CreatorPayoutRecord;
        affiliate?: AdminAffiliateAccount;
        error?: string;
      } | null;
      if (!res.ok || !data?.payout) {
        return {
          ok: false,
          error: data?.error || 'Unable to submit payout request.',
        };
      }
      setPayoutRequests((prev) => [data.payout!, ...prev]);
      if (data.affiliate) {
        setAdminAffiliates((prev) =>
          prev.map((a) =>
            a.creatorPartnerId === data.affiliate!.creatorPartnerId
              ? data.affiliate!
              : a
          )
        );
        setCreatorProfile((prev) => ({
          ...prev,
          balanceNpr: data.affiliate!.payableCommissionNpr,
        }));
      }
      void syncFromServer();
      return { ok: true, payout: data.payout };
    } catch {
      return {
        ok: false,
        error: 'Network error submitting withdrawal request.',
      };
    }
  };

  const handleAdminResolvePayout = async (
    payoutId: string,
    payload: {
      action: 'mark_paid' | 'reject';
      reference?: string;
      adminNote?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(
        `/api/admin/payouts/${encodeURIComponent(payoutId)}`,
        {
          method: 'PATCH',
          headers: adminHeaders(),
          body: JSON.stringify(payload),
        }
      );
      handleAdminUnauthorized(res);
      const data = (await res.json().catch(() => null)) as {
        payout?: CreatorPayoutRecord;
        affiliate?: AdminAffiliateAccount;
        error?: string;
      } | null;
      if (!res.ok || !data?.payout) {
        return {
          ok: false,
          error: data?.error || 'Could not resolve payout request.',
        };
      }
      setPayoutRequests((prev) =>
        prev.map((p) => (p.id === payoutId ? data.payout! : p))
      );
      if (data.affiliate) {
        setAdminAffiliates((prev) =>
          prev.map((a) =>
            a.creatorPartnerId === data.affiliate!.creatorPartnerId
              ? data.affiliate!
              : a
          )
        );
      }
      void syncFromServer();
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Network error updating payout request.',
      };
    }
  };

  const hydrateCreatorFromAccount = (
    aff: AdminAffiliateAccount,
    token?: string
  ) => {
    if (token) {
      saveCreatorToken(token);
    }
    const matchedEntries = orders
      .filter(
        (o) =>
          o.affiliateCodeUsed?.toUpperCase() === aff.referralCode.toUpperCase()
      )
      .map((o) => ({
        id: `comm-${o.id}`,
        orderId: o.id,
        date: o.date,
        productSummary: o.itemsSummary,
        orderTotalNpr: o.totalNpr,
        commissionNpr:
          o.affiliateCommissionNpr ??
          Math.round(o.totalNpr * (aff.tierPct / 100)),
        status:
          o.commissionSettled ||
          (o.status === 'Delivered' &&
            (o.paymentStatus === 'verified' ||
              o.paymentStatus === 'cod_collected'))
            ? ('Settled' as const)
            : ('Pending Delivery' as const),
      }));

    if (aff.creatorPartnerId === INITIAL_CREATOR_PROFILE.creatorPartnerId) {
      const existingOrderIds = new Set(matchedEntries.map((e) => e.orderId));
      const historicalSeedEntries =
        INITIAL_CREATOR_PROFILE.commissionHistory.filter(
          (e) => !existingOrderIds.has(e.orderId)
        );
      setCreatorProfile({
        ...INITIAL_CREATOR_PROFILE,
        fullName: aff.name || INITIAL_CREATOR_PROFILE.fullName,
        instagramHandle: aff.handle || INITIAL_CREATOR_PROFILE.instagramHandle,
        tiktokHandle:
          aff.tiktokHandle || INITIAL_CREATOR_PROFILE.tiktokHandle,
        deliveryAddress:
          aff.deliveryAddress || INITIAL_CREATOR_PROFILE.deliveryAddress,
        payoutTierPct: aff.tierPct,
        balanceNpr: aff.payableCommissionNpr,
        orders: aff.orders,
        commissionHistory: [...matchedEntries, ...historicalSeedEntries],
      });
    } else {
      setCreatorProfile({
        creatorPartnerId: aff.creatorPartnerId,
        fullName: aff.name,
        email: aff.email,
        instagramHandle: aff.handle,
        tiktokHandle: aff.tiktokHandle || aff.handle,
        audienceTier: `${aff.tierPct}% CareNest Approved Tier`,
        deliveryAddress: aff.deliveryAddress || 'Kathmandu, Nepal',
        referralCode: aff.referralCode,
        balanceNpr: aff.payableCommissionNpr,
        payoutTierPct: aff.tierPct,
        clicks: aff.clicks,
        orders: aff.orders,
        conversionRatePct:
          aff.clicks > 0
            ? Number(((aff.orders / aff.clicks) * 100).toFixed(2))
            : 0,
        enrolled: true,
        commissionHistory: matchedEntries,
        payoutHistory: [],
      });
    }
    setIsCreatorAuthenticated(true);
    setActivePortal('creator');
  };

  // Keep authenticated creator profile synced when server updates orders or tiers
  useEffect(() => {
    if (!isCreatorAuthenticated) return;
    const liveAff = adminAffiliates.find(
      (a) =>
        a.creatorPartnerId.toUpperCase() ===
        creatorProfile.creatorPartnerId.toUpperCase()
    );
    if (!liveAff) return;

    const liveEntries = orders
      .filter(
        (o) =>
          o.affiliateCodeUsed?.toUpperCase() ===
          liveAff.referralCode.toUpperCase()
      )
      .map((o) => ({
        id: `comm-${o.id}`,
        orderId: o.id,
        date: o.date,
        productSummary: o.itemsSummary,
        orderTotalNpr: o.totalNpr,
        commissionNpr:
          o.affiliateCommissionNpr ??
          Math.round(o.totalNpr * (liveAff.tierPct / 100)),
        status:
          o.commissionSettled ||
          (o.status === 'Delivered' &&
            (o.paymentStatus === 'verified' ||
              o.paymentStatus === 'cod_collected'))
            ? ('Settled' as const)
            : ('Pending Delivery' as const),
      }));

    setCreatorProfile((prev) => {
      const mergedHistory =
        liveAff.creatorPartnerId === INITIAL_CREATOR_PROFILE.creatorPartnerId
          ? [
              ...liveEntries,
              ...INITIAL_CREATOR_PROFILE.commissionHistory.filter(
                (seedEntry) =>
                  !liveEntries.some((le) => le.orderId === seedEntry.orderId)
              ),
            ]
          : liveEntries;

      return {
        ...prev,
        payoutTierPct: liveAff.tierPct,
        balanceNpr: liveAff.payableCommissionNpr,
        orders: liveAff.orders,
        commissionHistory: mergedHistory,
      };
    });
  }, [isCreatorAuthenticated, adminAffiliates, orders, creatorProfile.creatorPartnerId]);

  const openShopperAuth = (mode: AuthTabMode) => {
    setShopperAuthMode(mode);
    setShopperAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#12141C]">
      <Header
        activePortal={activePortal}
        onSelectPortal={(portal) => {
          setActivePortal(portal);
          if (portal === 'store') {
            setStoreSubView('shop');
          }
        }}
        cartCount={cartCount}
        onOpenBag={() => setIsBagOpen(true)}
        isShopperSignedIn={isShopperSignedIn}
        shopperName={shopperProfile.fullName}
        creatorPartnerId={
          isCreatorAuthenticated ? creatorProfile.creatorPartnerId : undefined
        }
        onOpenAuth={openShopperAuth}
        onSignOutInternal={() => {
          saveCreatorToken('');
          saveAdminToken('');
          setIsCreatorAuthenticated(false);
          setIsAdminAuthenticated(false);
          setActivePortal('store');
          setStoreSubView('shop');
        }}
      />

      <main className="flex-1">
        {activePortal === 'store' && (
          <StorePortal
            products={products}
            cart={cart}
            orders={orders}
            myOrders={shopperOwnOrders}
            isShopperSignedIn={isShopperSignedIn}
            shopperProfile={shopperProfile}
            onOpenShopperAuth={openShopperAuth}
            activeAffiliates={adminAffiliates}
            routineSteps={routineSteps}
            reviews={reviews}
            batches={batches}
            subView={storeSubView}
            initialBatchCode={scannerBatchOverride}
            promoApplied={promoApplied}
            promoOffers={promoOffers}
            offerSettings={offerSettings}
            activePromoCode={activePromoCode}
            onSetPromoCode={(code) => {
              setActivePromoCode(code);
              if (code) setActiveAffiliateCode('');
            }}
            activeAffiliateCode={activeAffiliateCode}
            onSetAffiliateCode={(code) => {
              setActiveAffiliateCode(code);
              if (code) setActivePromoCode('');
            }}
            onChangeSubView={setStoreSubView}
            onAddToCart={handleAddToCart}
            onAddBundleToCart={handleAddBundleToCart}
            onQuickBuy={handleQuickBuy}
            onApplyPromo={() => setPromoApplied(true)}
            onToggleRoutineStep={handleToggleRoutineStep}
            onAddRoutineStep={handleAddRoutineStep}
            onToggleHelpfulReview={handleToggleHelpfulReview}
            onAddReview={handleAddReview}
            onPlaceOrder={handlePlaceOrder}
            onCustomerUpdateOrder={handleCustomerUpdateOrder}
            onOrderSynced={handleSyncSingleOrder}
          />
        )}

        {activePortal === 'shopper' && (
          <ShopperPortal
            profile={shopperProfile}
            orders={isShopperSignedIn ? shopperOwnOrders : []}
            products={products}
            batches={batches}
            savedProductIds={savedProductIds}
            routineSteps={routineSteps}
            hasPartnerSavings={Boolean(activeAffiliateCode)}
            onUpdateProfile={(next) => {
              setShopperProfile(next);
              if (isShopperSignedIn && next.email) {
                fetch('/api/auth/shopper/profile', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(next),
                }).catch(() => {});
              }
            }}
            onCustomerUpdateOrder={handleCustomerUpdateOrder}
            onToggleSaveProduct={handleToggleSaveProduct}
            onAddToCart={handleAddToCart}
            onAddBundleToCart={handleAddBundleToCart}
            onReorderOrder={handleReorderOrder}
            onToggleRoutineStep={handleToggleRoutineStep}
            onAddRoutineStep={handleAddRoutineStep}
            onOpenStoreShop={() => {
              setActivePortal('store');
              setStoreSubView('shop');
            }}
            onOpenBatchScanner={(batchCode) => {
              setScannerBatchOverride(batchCode);
              setActivePortal('store');
              setStoreSubView('scan');
            }}
            onOpenFullTracker={() => {
              setActivePortal('store');
              setStoreSubView('track');
            }}
            onRefreshOrders={syncFromServer}
            isAuthenticated={isShopperSignedIn}
            onOpenAuth={openShopperAuth}
            onSignOut={() => {
              setIsShopperSignedIn(false);
              setActivePortal('store');
              setStoreSubView('shop');
            }}
          />
        )}

        {activePortal === 'creator' &&
          (isCreatorAuthenticated ? (
            <CreatorPortal
              profile={creatorProfile}
              products={products}
              commissionRules={commissionRules.filter(
                (r) =>
                  r.creatorPartnerId.toUpperCase() ===
                  creatorProfile.creatorPartnerId.toUpperCase()
              )}
              payoutRequests={payoutRequests.filter(
                (p) =>
                  !p.creatorPartnerId ||
                  p.creatorPartnerId.toUpperCase() ===
                    creatorProfile.creatorPartnerId.toUpperCase()
              )}
              onUpdateProfile={(next) => {
                const cappedTier = Math.min(99, Math.max(1, next.payoutTierPct));
                const updatedProfile = { ...next, payoutTierPct: cappedTier };
                setCreatorProfile(updatedProfile);
                setAdminAffiliates((prev) =>
                  prev.map((aff) =>
                    aff.creatorPartnerId === updatedProfile.creatorPartnerId
                      ? {
                          ...aff,
                          name: updatedProfile.fullName,
                          handle: updatedProfile.instagramHandle,
                          tiktokHandle: updatedProfile.tiktokHandle,
                          deliveryAddress: updatedProfile.deliveryAddress,
                        }
                      : aff
                  )
                );
                fetch('/api/creator/profile', {
                  method: 'PATCH',
                  headers: {
                    'Content-Type': 'application/json',
                    ...(creatorToken
                      ? { Authorization: `Bearer ${creatorToken}` }
                      : {}),
                  },
                  body: JSON.stringify({
                    creatorPartnerId: updatedProfile.creatorPartnerId,
                    name: updatedProfile.fullName,
                    handle: updatedProfile.instagramHandle,
                    tiktokHandle: updatedProfile.tiktokHandle,
                    deliveryAddress: updatedProfile.deliveryAddress,
                  }),
                })
                  .then(() => syncFromServer())
                  .catch(() => {});
              }}
              onSubmitPayoutRequest={handleCreatorRequestPayout}
              onPreviewStoreWithCode={(code) => {
                setActiveAffiliateCode(code);
                setActivePortal('store');
                setStoreSubView('shop');
              }}
            />
          ) : (
            <PrivatePortalGate
              key="gate-creator"
              mode="creator"
              affiliates={adminAffiliates}
              onAuthenticatedCreator={hydrateCreatorFromAccount}
              onAuthenticatedAdmin={() => {}}
              onReturnToStore={() => {
                setActivePortal('store');
                setStoreSubView('shop');
              }}
            />
          ))}

        {activePortal === 'admin' &&
          (isAdminAuthenticated ? (
            <AdminPortal
              orders={orders}
              products={products}
              creatorProfile={creatorProfile}
              affiliates={adminAffiliates}
              commissionRules={commissionRules}
              batches={batches}
              payoutRequests={payoutRequests}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onVerifyOrderPayment={handleVerifyOrderPayment}
              onRejectOrderPayment={handleRejectOrderPayment}
              onMarkCodCollected={handleMarkCodCollected}
              onApproveAffiliate={handleApproveAffiliate}
              onToggleAffiliateStatus={handleToggleAffiliateStatus}
              onChangeAffiliateTier={handleChangeAffiliateTier}
              onSettleAffiliatePayout={handleSettleAffiliatePayout}
              onUpsertCommissionRule={handleUpsertCommissionRule}
              onDeleteCommissionRule={handleDeleteCommissionRule}
              onResolvePayout={handleAdminResolvePayout}
              onUpsertBatch={handleUpsertBatch}
              onDeleteBatch={handleDeleteBatch}
              onRestockProduct={handleRestockProduct}
              onUpdateProductCommission={handleUpdateProductCommission}
              onAddProduct={handleAddProduct}
              onUpdateProductPricing={handleUpdateProductPricing}
              onDeleteProduct={handleDeleteProduct}
              onAddAffiliate={handleAddAffiliate}
              promoOffers={promoOffers}
              offerSettings={offerSettings}
              onCreatePromoOffer={handleCreatePromoOffer}
              onUpdatePromoOffer={handleUpdatePromoOffer}
              onDeletePromoOffer={handleDeletePromoOffer}
              onUpdateOfferSettings={handleUpdateOfferSettings}
              onRefreshData={syncFromServer}
            />
          ) : (
            <PrivatePortalGate
              key="gate-admin"
              mode="admin"
              affiliates={adminAffiliates}
              onAuthenticatedCreator={() => {}}
              onAuthenticatedAdmin={(_adminEmail, token) => {
                if (token) saveAdminToken(token);
                setIsAdminAuthenticated(true);
                setActivePortal('admin');
              }}
              onReturnToStore={() => {
                setActivePortal('store');
                setStoreSubView('shop');
              }}
            />
          ))}
      </main>

      {/* Public Storefront Footer — ZERO Creator or Admin login buttons */}
      <footer className="border-t border-[#12141C]/10 bg-white/60 py-6 pb-24 md:pb-16 px-4 sm:px-6 lg:px-8 mb-14 md:mb-0">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#12141C]/60">
          <p
            onDoubleClick={() => setStealthLauncherOpen(true)}
            className="select-none"
          >
            Skin AID by CareNest · Managed by CareNest · 3P Mfg: Phytomax Care Pvt. Ltd., Chitwan
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => {
                setActivePortal('store');
                setStoreSubView('track');
              }}
              className="hover:text-[#153B24] cursor-pointer"
            >
              Track Order
            </button>
            <button
              type="button"
              onClick={() => {
                setActivePortal('store');
                setStoreSubView('scan');
              }}
              className="hover:text-[#153B24] cursor-pointer"
            >
              Batch COA Scanner
            </button>
            <button
              type="button"
              onClick={() => setActivePortal('shopper')}
              className="hover:text-[#153B24] cursor-pointer"
            >
              My Account
            </button>
            <WhatsAppInlineHelpLink
              label="WhatsApp Help · 9747585661"
              message={buildCareNestWhatsAppMessage({
                activePortal,
                storeSubView,
                orderReference: shopperOwnOrders[0]?.id,
                cartCount,
                shopperName: shopperProfile.fullName,
                isShopperSignedIn,
              })}
            />
            {!isShopperSignedIn && (
              <>
                <button
                  type="button"
                  onClick={() => openShopperAuth('signin')}
                  className="hover:text-[#153B24] cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => openShopperAuth('signup')}
                  className="hover:text-[#153B24] font-medium text-[#153B24] cursor-pointer"
                >
                  Create Account
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      <ShopperAuthModal
        isOpen={shopperAuthModalOpen}
        initialMode={shopperAuthMode}
        affiliates={adminAffiliates}
        onClose={() => setShopperAuthModalOpen(false)}
        onAuthenticated={(profile) => {
          setShopperProfile(profile);
          setIsShopperSignedIn(true);
        }}
        onAuthenticatedCreator={hydrateCreatorFromAccount}
        onAuthenticatedAdmin={(_adminEmail, token) => {
          if (token) saveAdminToken(token);
          setIsAdminAuthenticated(true);
          setActivePortal('admin');
        }}
      />

      {stealthLauncherOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stealth-portal-title"
          className="fixed inset-0 z-50 bg-[#12141C]/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#12141C]/15 p-6 space-y-4 shadow-xl">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#153B24]">
                Restricted Internal Access
              </p>
              <h2
                id="stealth-portal-title"
                className="font-display text-xl font-semibold text-[#12141C] mt-0.5"
              >
                Select Private Portal
              </h2>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setStealthLauncherOpen(false);
                  setActivePortal('creator');
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#153B24] text-white text-xs font-semibold cursor-pointer"
              >
                Creator Partner Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setStealthLauncherOpen(false);
                  setActivePortal('admin');
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#12141C] text-white text-xs font-semibold cursor-pointer"
              >
                CareNest Admin Sign In
              </button>
              <button
                type="button"
                onClick={() => setStealthLauncherOpen(false)}
                className="w-full min-h-[38px] text-xs text-[#12141C]/60 hover:text-[#12141C] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <CartDrawer
        isOpen={isBagOpen}
        items={cart}
        city={isShopperSignedIn ? shopperProfile.city : undefined}
        promoApplied={promoApplied}
        activeAffiliateCode={activeAffiliateCode}
        activePromoCode={activePromoCode}
        promoOffers={promoOffers}
        offerSettings={offerSettings}
        onClose={() => setIsBagOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onCheckout={() => {
          setIsBagOpen(false);
          setActivePortal('store');
          setStoreSubView('checkout');
        }}
      />

      <WhatsAppHelpButton
        activePortal={activePortal}
        storeSubView={storeSubView}
        orderReference={shopperOwnOrders[0]?.id}
        cartCount={cartCount}
        shopperName={shopperProfile.fullName}
        isShopperSignedIn={isShopperSignedIn}
        isHidden={isBagOpen || shopperAuthModalOpen || stealthLauncherOpen}
      />
      <GeminiStudioDrawer activePortal={activePortal} />
    </div>
  );
}
