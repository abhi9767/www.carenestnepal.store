import type { PortalView, StoreSubView } from '../types';

export const WHATSAPP_HELP_NUMBER = '9747585661';
export const WHATSAPP_BASE_URL = 'https://wa.me/9779747585661';

export interface CareNestWhatsAppContext {
  activePortal: PortalView;
  storeSubView?: StoreSubView;
  orderReference?: string;
  cartCount?: number;
  shopperName?: string;
  isShopperSignedIn?: boolean;
}

export function buildWhatsAppHelpUrl(message?: string): string {
  const cleanMsg = message?.trim();
  if (!cleanMsg) return WHATSAPP_BASE_URL;
  return `${WHATSAPP_BASE_URL}?text=${encodeURIComponent(cleanMsg)}`;
}

export function buildCareNestWhatsAppMessage({
  activePortal,
  storeSubView,
  orderReference,
  cartCount,
  shopperName,
  isShopperSignedIn,
}: CareNestWhatsAppContext): string {
  const refTag = orderReference?.trim() ? ` (Order #${orderReference.trim()})` : '';
  const nameTag =
    isShopperSignedIn && shopperName?.trim()
      ? ` My name is ${shopperName.trim().split(' ')[0]}.`
      : '';

  if (activePortal === 'admin') {
    return 'Hello CareNest Support, reaching out from the CareNest Admin Console for assistance.';
  }

  if (activePortal === 'creator') {
    return 'Hello CareNest Support, I have a question regarding the Skin AID Creator Studio.';
  }

  if (activePortal === 'shopper') {
    return `Hello CareNest Support,${nameTag} I need help with my Skin AID customer account${refTag}.`.replace(
      /\s+/g,
      ' '
    );
  }

  if (storeSubView === 'checkout') {
    const bagPart =
      typeof cartCount === 'number' && cartCount > 0
        ? ` (${cartCount} item${cartCount === 1 ? '' : 's'} in bag)`
        : '';
    return `Hello CareNest Support,${nameTag} I need help completing my Skin AID checkout${refTag || bagPart}.`.replace(
      /\s+/g,
      ' '
    );
  }

  if (storeSubView === 'track') {
    return `Hello CareNest Support,${nameTag} I need help tracking or updating my Skin AID order${refTag}.`.replace(
      /\s+/g,
      ' '
    );
  }

  if (storeSubView === 'scan') {
    return 'Hello CareNest Support, I have a question about Skin AID batch verification & HPLC COA.';
  }

  if (storeSubView === 'routine') {
    return 'Hello CareNest Support, I would like guidance on building my Skin AID skincare routine.';
  }

  return `Hello CareNest Support,${nameTag} I have an inquiry regarding Skin AID by CareNest products.`.replace(
    /\s+/g,
    ' '
  );
}

export function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.12c-.24.68-1.42 1.3-1.97 1.38-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.38-5.15-4.58-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.61-.38.81-.38.2 0 .41.01.59.01.19 0 .44-.07.69.53.25.61.86 2.1.94 2.25.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.13.65-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.08.13.08.73-.16 1.41Z" />
    </svg>
  );
}

interface WhatsAppHelpButtonProps extends CareNestWhatsAppContext {
  isHidden?: boolean;
}

export function WhatsAppHelpButton({
  activePortal,
  storeSubView,
  orderReference,
  cartCount,
  shopperName,
  isShopperSignedIn,
  isHidden = false,
}: WhatsAppHelpButtonProps) {
  if (isHidden) return null;

  const message = buildCareNestWhatsAppMessage({
    activePortal,
    storeSubView,
    orderReference,
    cartCount,
    shopperName,
    isShopperSignedIn,
  });
  const href = buildWhatsAppHelpUrl(message);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat on WhatsApp at ${WHATSAPP_HELP_NUMBER} for CareNest help`}
      title={`Need help? WhatsApp CareNest at ${WHATSAPP_HELP_NUMBER}`}
      className={`fixed left-3 sm:left-6 z-40 inline-flex items-center gap-2 px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl bg-white/95 backdrop-blur-md text-[#12141C] shadow-lg border border-[#153B24]/20 hover:border-[#25D366] hover:bg-white transition-all print:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153B24] ${
        activePortal === 'store'
          ? 'bottom-16 sm:bottom-20 md:bottom-6'
          : 'bottom-4 md:bottom-6'
      }`}
    >
      <span className="w-7 h-7 rounded-lg bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-xs">
        <WhatsAppIcon className="w-4 h-4" />
      </span>
      <span className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 leading-tight text-left">
        <span className="text-[11px] sm:text-xs font-semibold text-[#12141C]">
          WhatsApp Help
        </span>
        <span
          aria-hidden="true"
          className="hidden sm:inline text-[#12141C]/35 text-xs"
        >
          ·
        </span>
        <span className="text-[10px] sm:text-xs font-mono font-semibold text-[#153B24]">
          {WHATSAPP_HELP_NUMBER}
        </span>
      </span>
    </a>
  );
}

interface WhatsAppInlineHelpLinkProps {
  message?: string;
  label?: string;
  className?: string;
}

export function WhatsAppInlineHelpLink({
  message,
  label = `WhatsApp Help (${WHATSAPP_HELP_NUMBER})`,
  className = '',
}: WhatsAppInlineHelpLinkProps) {
  const href = buildWhatsAppHelpUrl(message);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Contact CareNest on WhatsApp at ${WHATSAPP_HELP_NUMBER}`}
      className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#153B24] hover:text-[#128C7E] transition-colors ${className}`}
    >
      <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
      <span>{label}</span>
    </a>
  );
}
