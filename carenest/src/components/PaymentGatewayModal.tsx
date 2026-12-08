import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileImage,
  Landmark,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { PaymentMethod } from '../types';

export type OnlineGatewayMethod = Exclude<PaymentMethod, 'COD'>;

export interface SubmittedPaymentProof {
  transactionId: string;
  remarks?: string;
  receivingId: string;
  orderReference: string;
  submittedAt: string;
  receiptImageDataUrl?: string;
}

const SAFE_RECEIPT_RE =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

function resizeReceiptImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a PNG, JPG, or WEBP image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read receipt image.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () =>
        reject(new Error('Invalid receipt image format. Use PNG, JPG, or WEBP.'));
      img.onload = () => {
        const maxDim = 800;
        const scale = Math.min(
          1,
          maxDim / Math.max(img.width || 1, img.height || 1)
        );
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing unavailable in this browser.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        if (!SAFE_RECEIPT_RE.test(compressed) || compressed.length > 900_000) {
          reject(
            new Error('Receipt image is too large even after compression.')
          );
          return;
        }
        resolve(compressed);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

interface PaymentGatewayModalProps {
  isOpen: boolean;
  method: OnlineGatewayMethod;
  amountNpr: number;
  orderReference: string;
  customerName: string;
  customerPhone: string;
  onClose: () => void;
  onSubmitted: (proof: SubmittedPaymentProof) => void;
}

const GATEWAY_CONFIG: Record<
  OnlineGatewayMethod,
  {
    title: string;
    qrSrc: string;
    qrAlt: string;
    headerClass: string;
    receivingId?: string;
    accountName: string;
    bankLabel: string;
    instructions: string;
  }
> = {
  eSewa: {
    title: 'eSewa QR / Direct Transfer',
    qrSrc: '/qr-esewa.jpg',
    qrAlt: 'CareNest eSewa Payment QR - Mithu Gautam Subedi (9767216045)',
    headerClass: 'bg-[#1C6B37]',
    receivingId: '9767216045',
    accountName: 'Mithu Gautam Subedi',
    bankLabel: 'eSewa Mobile ID',
    instructions:
      'Open eSewa app → Scan QR or Send Money to 9767216045 → Put Order Reference in remarks → Enter your Transaction Code below.',
  },
  Khalti: {
    title: 'Khalti QR / Direct Transfer',
    qrSrc: '/qr-khalti.jpg',
    qrAlt: 'CareNest Khalti Payment QR - Abhishek Subedi (9767216045)',
    headerClass: 'bg-[#4E2A84]',
    receivingId: '9767216045',
    accountName: 'Abhishek Subedi',
    bankLabel: 'Khalti Mobile ID',
    instructions:
      'Open Khalti by IME app → Scan QR or Transfer to 9767216045 → Add Order Reference → Enter your Khalti Transaction ID below.',
  },
  'Kumari Bank': {
    title: 'Kumari Bank Transfer (QR)',
    qrSrc: '/qr-kumari-bank.jpg',
    qrAlt: 'Kumari Bank Limited Payment QR for CareNest Skin AID',
    headerClass: 'bg-[#0F4C81]',
    accountName: 'Kumari Bank Limited QR',
    bankLabel: 'Kumari Smart / Fonepay Bank Scan',
    instructions:
      'Open any Nepal Mobile Banking app → Scan this Kumari Bank Limited QR → Pay exact NPR amount → Submit the bank Reference / Trace ID below.',
  },
};

export function PaymentGatewayModal({
  isOpen,
  method,
  amountNpr,
  orderReference,
  customerName,
  customerPhone,
  onClose,
  onSubmitted,
}: PaymentGatewayModalProps) {
  const [transactionId, setTransactionId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTransactionId('');
    setRemarks('');
    setScreenshotName('');
    setReceiptDataUrl('');
    setCopiedId(false);
    setCopiedAmount(false);
    setErrorMsg(null);
  }, [isOpen, method, orderReference]);

  if (!isOpen) return null;

  const cfg = GATEWAY_CONFIG[method];
  const receivingDisplay = cfg.receivingId
    ? `${cfg.receivingId} (${cfg.accountName})`
    : cfg.accountName;

  const handleCopy = async (text: string, which: 'id' | 'amount') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors in restricted frames
    }
    if (which === 'id') {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } else {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 1800);
    }
  };

  const handleSubmitProof = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanTxn = transactionId.trim();
    if (cleanTxn.length < 4) {
      setErrorMsg(
        `Please enter your valid ${method} Transaction ID / Reference Number (at least 4 characters).`
      );
      return;
    }

    const combinedRemarks = [
      remarks.trim(),
      screenshotName ? `Screenshot attached: ${screenshotName}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const nowFormatted = new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    setIsSubmitting(true);
    try {
      let submittedAt = nowFormatted;
      try {
        const res = await fetch('/api/payments/submit-proof', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderReference,
            method,
            amountNpr,
            transactionId: cleanTxn,
            remarks: combinedRemarks || undefined,
            receivingId: receivingDisplay,
            customerName,
            customerPhone,
            receiptImageDataUrl: receiptDataUrl || undefined,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.submittedAt) {
          submittedAt = String(data.submittedAt);
        } else if (res.status === 400 && data?.error) {
          setErrorMsg(data.error);
          return;
        }
      } catch {
        // Proceed cleanly offline/static with pending_verification status
      }

      onSubmitted({
        transactionId: cleanTxn,
        remarks: combinedRemarks || undefined,
        receivingId: receivingDisplay,
        orderReference,
        submittedAt,
        receiptImageDataUrl: receiptDataUrl || undefined,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-gateway-title"
      className="fixed inset-0 z-50 bg-[#12141C]/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white border border-[#12141C]/15 shadow-2xl overflow-hidden my-auto">
        {/* Top Modal Header */}
        <div
          className={`${cfg.headerClass} text-white px-6 py-5 flex items-start justify-between gap-4`}
        >
          <div className="space-y-1">
            <p className="text-[11px] font-mono uppercase tracking-wider text-white/85 inline-flex items-center gap-1.5">
              {method === 'Kumari Bank' ? (
                <Landmark className="w-3.5 h-3.5" />
              ) : (
                <Wallet className="w-3.5 h-3.5" />
              )}
              <span>{cfg.title}</span>
            </p>
            <div className="flex items-center gap-3 flex-wrap">
              <h2
                id="payment-gateway-title"
                className="font-display text-2xl sm:text-3xl font-semibold tabular-nums"
              >
                NPR {amountNpr.toLocaleString()}
              </h2>
              <button
                type="button"
                onClick={() => handleCopy(String(amountNpr), 'amount')}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-mono font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedAmount ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy NPR</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-xs font-mono text-white/85">
              Order Ref: <span className="font-semibold text-white">{orderReference}</span> · CareNest Nepal
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment window"
            className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmitProof}
          className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto"
        >
          {errorMsg && (
            <div className="rounded-xl bg-[#9E1B24]/8 border border-[#9E1B24]/25 px-3.5 py-2.5 text-xs font-medium text-[#9E1B24] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Receiving QR Card */}
          <div className="rounded-2xl bg-[#FAF8F5] border border-[#12141C]/12 p-4 space-y-3 text-center">
            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-semibold text-[#12141C] inline-flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-[#153B24]" />
                <span>Scan to Pay Exact NPR {amountNpr.toLocaleString()}</span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#153B24]">
                Ref: {orderReference}
              </span>
            </div>

            <div className="mx-auto w-fit rounded-2xl bg-white border border-[#12141C]/12 p-2.5 shadow-xs">
              <img
                src={cfg.qrSrc}
                alt={cfg.qrAlt}
                className="w-56 sm:w-60 h-auto max-h-72 object-contain rounded-lg mx-auto"
              />
            </div>

            {/* Receiving Account Details & Copy */}
            <div className="rounded-xl bg-white border border-[#12141C]/12 p-3 text-left space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-[#12141C]/55">
                    {cfg.bankLabel} · Account Name
                  </p>
                  <p className="text-sm font-semibold text-[#12141C]">
                    {cfg.accountName}
                  </p>
                </div>
                {cfg.receivingId && (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#153B24]">
                      {cfg.receivingId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(cfg.receivingId!, 'id')}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#153B24] hover:bg-[#0F2C1B] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-[#12141C]/65 leading-relaxed">
                {cfg.instructions}
              </p>
            </div>
          </div>

          {/* Shopper Proof Inputs */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="proof-txn-id"
                className="block text-xs font-semibold text-[#12141C] mb-1"
              >
                {method} Transaction ID / Reference Number *
              </label>
              <input
                id="proof-txn-id"
                type="text"
                required
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                placeholder="e.g., 08H4K912P or Fonepay/Khalti Ref ID"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#12141C]/20 bg-[#FAF8F5] font-mono text-sm text-[#12141C] focus:outline-none focus:border-[#153B24]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="proof-remarks"
                  className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                >
                  Payment Remarks (Optional)
                </label>
                <input
                  id="proof-remarks"
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Sender name or wallet note"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-xs text-[#12141C] focus:outline-none focus:border-[#153B24]"
                />
              </div>

              <div>
                <label
                  htmlFor="proof-screenshot"
                  className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                >
                  Payment Screenshot (Optional)
                </label>
                <label
                  htmlFor="proof-screenshot"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-dashed border-[#12141C]/25 bg-[#FAF8F5] hover:border-[#153B24] text-xs text-[#12141C]/70 flex items-center gap-2 cursor-pointer truncate"
                >
                  <FileImage className="w-4 h-4 text-[#153B24] shrink-0" />
                  <span className="truncate">
                    {screenshotName || 'Attach receipt image'}
                  </span>
                </label>
                <input
                  id="proof-screenshot"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) {
                      setScreenshotName('');
                      setReceiptDataUrl('');
                      return;
                    }
                    setErrorMsg(null);
                    try {
                      const compressed = await resizeReceiptImageFile(file);
                      setScreenshotName(file.name);
                      setReceiptDataUrl(compressed);
                    } catch (err) {
                      setScreenshotName('');
                      setReceiptDataUrl('');
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'Could not attach receipt screenshot.'
                      );
                    }
                  }}
                  className="sr-only"
                />
              </div>
            </div>

            {receiptDataUrl && SAFE_RECEIPT_RE.test(receiptDataUrl) && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={receiptDataUrl}
                    alt="Uploaded QR payment receipt preview"
                    className="w-12 h-12 rounded-lg object-cover border border-emerald-300 bg-white shrink-0"
                  />
                  <div className="min-w-0 text-[11px]">
                    <p className="font-semibold text-[#153B24] truncate">
                      Receipt attached ({screenshotName || 'screenshot.jpg'})
                    </p>
                    <p className="text-[#12141C]/60">
                      Resized &amp; stored for CareNest Admin verification.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptDataUrl('');
                    setScreenshotName('');
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[#12141C]/15 bg-white text-[11px] font-semibold text-[#9E1B24] hover:bg-rose-50 cursor-pointer shrink-0"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] text-amber-950 leading-relaxed">
            Your order is submitted as <strong>Pending Payment Verification</strong>. CareNest Admin verifies receipt in {method} before marking your order <strong>Payment Verified</strong> and dispatching from Bharatpur-16 Lab.
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#153B24] hover:bg-[#102E1C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isSubmitting
                ? 'Submitting Payment Proof...'
                : `Submit Payment Proof (NPR ${amountNpr.toLocaleString()})`}
            </span>
          </button>

          <p className="text-[11px] text-[#12141C]/55 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#153B24]" />
            <span>CareNest Direct QR Verification · Zero Gateway Surcharge</span>
          </p>
        </form>
      </div>
    </div>
  );
}
