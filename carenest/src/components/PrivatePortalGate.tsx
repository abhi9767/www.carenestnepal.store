import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AdminAffiliateAccount } from '../types';

interface PrivatePortalGateProps {
  mode: 'creator' | 'admin';
  affiliates?: AdminAffiliateAccount[];
  onAuthenticatedCreator: (
    affiliate: AdminAffiliateAccount,
    token: string
  ) => void;
  onAuthenticatedAdmin: (adminEmail: string, token: string) => void;
  onReturnToStore: () => void;
}

async function parsePortalAuthResponse<T>(
  res: Response
): Promise<{ isJson: boolean; data: T | null }> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return { isJson: false, data: null };
  }
  try {
    const data = (await res.json()) as T;
    return { isJson: true, data };
  } catch {
    return { isJson: false, data: null };
  }
}

export function PrivatePortalGate({
  mode,
  onAuthenticatedCreator,
  onAuthenticatedAdmin,
  onReturnToStore,
}: PrivatePortalGateProps) {
  const [identifier, setIdentifier] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isCreator = mode === 'creator';

  useEffect(() => {
    setIdentifier('');
    setPasscode('');
    setErrorMsg(null);
    setIsSubmitting(false);
    setShowPasscode(false);
  }, [mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanId = identifier.trim();
    const cleanPass = passcode.trim();
    if (!cleanId || !cleanPass) {
      setErrorMsg(
        isCreator
          ? 'Enter your CareNest-issued Creator Partner ID (or email) and passcode.'
          : 'Enter your CareNest Admin email or mobile number and password.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (isCreator) {
        try {
          const res = await fetch('/api/auth/creator/signin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              creatorPartnerId: cleanId,
              passcode: cleanPass,
            }),
          });
          const { isJson, data: apiData } = await parsePortalAuthResponse<{
            affiliate?: AdminAffiliateAccount;
            token?: string;
            error?: string;
          }>(res);

          if (res.ok && isJson && apiData?.affiliate && apiData?.token) {
            onAuthenticatedCreator(apiData.affiliate, apiData.token);
            return;
          }
          if (res.status === 404 || res.status === 405 || !isJson) {
            setErrorMsg(
              `CareNest authentication API (/api/auth/creator/signin) returned HTTP ${res.status}. Ensure the CareNest backend / Vercel /api functions are deployed.`
            );
            return;
          }

          setErrorMsg(
            apiData?.error ||
              'Creator Partner ID not recognized or passcode is invalid.'
          );
        } catch {
          setErrorMsg(
            'Unable to reach CareNest authentication server. Please try again.'
          );
        }
      } else {
        try {
          const res = await fetch('/api/auth/admin/signin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: cleanId,
              password: cleanPass,
            }),
          });
          const { isJson, data: apiData } = await parsePortalAuthResponse<{
            adminEmail?: string;
            token?: string;
            error?: string;
          }>(res);

          if (res.ok && isJson && apiData?.token) {
            onAuthenticatedAdmin(
              apiData.adminEmail || cleanId,
              apiData.token
            );
            return;
          }
          if (res.status === 404 || res.status === 405 || !isJson) {
            setErrorMsg(
              `CareNest Admin API (/api/auth/admin/signin) returned HTTP ${res.status}. Ensure the CareNest backend / Vercel /api functions are deployed.`
            );
            return;
          }

          setErrorMsg(
            apiData?.error || 'Invalid CareNest Admin credentials.'
          );
        } catch {
          setErrorMsg(
            'Unable to reach CareNest Admin authentication server. Please try again.'
          );
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#FAF8F5] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl bg-white border border-[#12141C]/15 shadow-xl overflow-hidden">
        <div
          className={`p-6 sm:p-7 text-white space-y-2 ${
            isCreator ? 'bg-[#153B24]' : 'bg-[#12141C]'
          }`}
        >
          <p className="text-[11px] font-medium text-emerald-300 inline-flex items-center gap-1.5">
            {isCreator ? (
              <BadgeCheck className="w-3.5 h-3.5" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            <span>
              {isCreator
                ? 'Private Partner Portal · Skin AID by CareNest'
                : 'Internal Operations · CareNest HQ'}
            </span>
          </p>
          <h1 className="font-display text-2xl font-semibold">
            {isCreator ? 'Creator Partner Sign In' : 'CareNest Admin Sign In'}
          </h1>
          <p className="text-xs text-white/75 leading-relaxed">
            {isCreator
              ? 'Sign in with the official Creator Partner ID (or email) and passcode issued to you by CareNest Admin.'
              : 'Restricted access for CareNest Administrators managing Skin AID inventory, 3P Phytomax Care economics, and Creator Partner IDs.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-5">
          {errorMsg && (
            <div className="rounded-xl bg-[#9E1B24]/8 border border-[#9E1B24]/25 px-4 py-3 text-xs font-medium text-[#9E1B24] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="gate-id"
              className="block text-xs font-semibold text-[#12141C]/75 mb-1.5"
            >
              {isCreator
                ? 'Creator Partner ID or Email'
                : 'Admin Email or Nepal Mobile (+977)'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#12141C]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="gate-id"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  isCreator ? 'CN-CR-XXXX' : 'Email or Nepal mobile (+977)'
                }
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm text-[#12141C] focus:outline-none focus:border-[#153B24]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="gate-passcode"
              className="block text-xs font-semibold text-[#12141C]/75 mb-1.5"
            >
              {isCreator ? 'Passcode' : 'Password'}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#12141C]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="gate-passcode"
                type={showPasscode ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={
                  isCreator ? 'Enter issued passcode' : 'Enter admin password'
                }
                className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm text-[#12141C] focus:outline-none focus:border-[#153B24]"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={
                  showPasscode
                    ? isCreator
                      ? 'Hide passcode'
                      : 'Hide password'
                    : isCreator
                      ? 'Show passcode'
                      : 'Show password'
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#12141C]/50 hover:text-[#12141C] cursor-pointer"
              >
                {showPasscode ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {isCreator && (
            <div className="rounded-xl bg-[#FAF8F5] border border-[#12141C]/10 p-3.5 text-xs text-[#12141C]/70 leading-relaxed">
              Creator self-registration is disabled. Only{' '}
              <strong>CareNest Admin</strong> can issue a Creator Partner ID and
              passcode.
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className={`w-full min-h-[48px] px-6 py-3 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
              isCreator
                ? 'bg-[#153B24] hover:bg-[#102E1C]'
                : 'bg-[#9E1B24] hover:bg-[#82141C]'
            }`}
          >
            <span>
              {isSubmitting
                ? 'Verifying Credentials...'
                : isCreator
                  ? 'Enter Creator Studio'
                  : 'Enter CareNest Admin Console'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onReturnToStore}
            className="w-full min-h-[40px] text-xs font-medium text-[#12141C]/65 hover:text-[#153B24] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Skin AID Store</span>
          </button>
        </form>
      </div>
    </div>
  );
}
