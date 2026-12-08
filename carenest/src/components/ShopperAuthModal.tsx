import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { AdminAffiliateAccount, ShopperProfile } from '../types';
import { NepalCityCombobox } from './NepalCityCombobox';

export type AuthTabMode = 'signin' | 'signup';

interface ShopperAuthModalProps {
  isOpen: boolean;
  initialMode?: AuthTabMode;
  affiliates?: AdminAffiliateAccount[];
  onClose: () => void;
  onAuthenticated: (profile: ShopperProfile, token: string) => void;
  onAuthenticatedCreator?: (
    affiliate: AdminAffiliateAccount,
    token: string
  ) => void;
  onAuthenticatedAdmin?: (adminEmail: string, token: string) => void;
}

const ADMIN_EMAIL_ALIASES = new Set([
  'subediglobal2270@gmail.com',
  'admin@carenest.com.np',
  'admin@carenest.np',
]);

function isAdminLoginIdentifier(rawId: string): boolean {
  const lower = rawId.trim().toLowerCase();
  if (ADMIN_EMAIL_ALIASES.has(lower)) return true;
  const digits = rawId.replace(/\D/g, '');
  return (
    digits === '9767216045' ||
    digits === '9779767216045' ||
    digits === '009779767216045'
  );
}

async function parseAuthResponse<T>(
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

export function ShopperAuthModal({
  isOpen,
  initialMode = 'signin',
  affiliates = [],
  onClose,
  onAuthenticated,
  onAuthenticatedCreator,
  onAuthenticatedAdmin,
}: ShopperAuthModalProps) {
  const [mode, setMode] = useState<AuthTabMode>(initialMode);

  // Sign In fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  // Sign Up fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+977 98');
  const [city, setCity] = useState('Lalitpur');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMessage(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  // Password strength calculation for Sign Up
  const hasMinLen = password.length >= 8;
  const hasUpperOrNum = /[A-Z]/.test(password) && /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const strengthScore =
    (hasMinLen ? 1 : 0) + (hasUpperOrNum ? 1 : 0) + (hasSpecial ? 1 : 0);

  const handleSignInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const idTrim = loginIdentifier.trim();
    const passTrim = loginPassword.trim();
    if (!idTrim || !passTrim) {
      setErrorMessage(
        'Please enter your email or Nepal mobile number and password.'
      );
      return;
    }

    const lowerId = idTrim.toLowerCase();
    const upperId = idTrim.toUpperCase();

    setIsSubmitting(true);
    try {
      // 1) Silent CareNest Admin routing (server-verified only)
      if (isAdminLoginIdentifier(idTrim) && onAuthenticatedAdmin) {
        try {
          const res = await fetch('/api/auth/admin/signin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: idTrim, password: passTrim }),
          });
          const { isJson, data: adminData } = await parseAuthResponse<{
            adminEmail?: string;
            token?: string;
            error?: string;
          }>(res);
          if (res.ok && isJson && adminData?.token) {
            onAuthenticatedAdmin(
              adminData.adminEmail || idTrim,
              adminData.token
            );
            onClose();
            return;
          }
          if (res.status === 404 || res.status === 405 || !isJson) {
            setErrorMessage(
              `CareNest authentication API (/api/auth/admin/signin) is unavailable on this host (HTTP ${res.status}). Redeploy with CareNest /api backend functions enabled.`
            );
            return;
          }
          setErrorMessage(
            adminData?.error ||
              (res.status === 401
                ? 'Invalid CareNest Admin credentials.'
                : `Admin sign-in failed (HTTP ${res.status}).`)
          );
          return;
        } catch {
          setErrorMessage('Unable to connect to authentication server.');
          return;
        }
      }

      // 2) Silent Creator Partner routing (server-verified only)
      const localCreatorMatch = affiliates.find(
        (a) =>
          a.creatorPartnerId.toUpperCase() === upperId ||
          (a.email && a.email.toLowerCase() === lowerId)
      );
      if (
        (localCreatorMatch || upperId.startsWith('CN-CR-')) &&
        onAuthenticatedCreator
      ) {
        try {
          const res = await fetch('/api/auth/creator/signin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              creatorPartnerId: idTrim,
              passcode: passTrim,
            }),
          });
          const { isJson, data: crData } = await parseAuthResponse<{
            affiliate?: AdminAffiliateAccount;
            token?: string;
            error?: string;
          }>(res);

          if (res.ok && isJson && crData?.affiliate && crData?.token) {
            onAuthenticatedCreator(crData.affiliate, crData.token);
            onClose();
            return;
          }
          if (res.status === 404 || res.status === 405 || !isJson) {
            setErrorMessage(
              `CareNest partner API (/api/auth/creator/signin) is unavailable on this host (HTTP ${res.status}). Redeploy with CareNest /api backend functions enabled.`
            );
            return;
          }

          setErrorMessage(
            crData?.error || 'Invalid Creator Partner ID or passcode.'
          );
        } catch {
          setErrorMessage('Unable to connect to CareNest Partner server.');
        }
        return;
      }

      // 3) Standard Shopper authentication
      try {
        const res = await fetch('/api/auth/shopper/signin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: idTrim,
            password: loginPassword,
            rememberDevice,
          }),
        });
        const { isJson, data: shopperData } = await parseAuthResponse<{
          profile?: ShopperProfile;
          token?: string;
          error?: string;
        }>(res);

        if (res.ok && isJson && shopperData?.profile && shopperData?.token) {
          onAuthenticated(shopperData.profile, shopperData.token);
          onClose();
          return;
        }
        if (res.status === 404 || res.status === 405 || !isJson) {
          setErrorMessage(
            `CareNest sign-in API (/api/auth/shopper/signin) is unavailable on this host (HTTP ${res.status}). Redeploy with CareNest /api backend functions enabled.`
          );
          return;
        }

        setErrorMessage(
          shopperData?.error || 'Invalid email/mobile number or password.'
        );
      } catch {
        setErrorMessage('Unable to connect to CareNest sign-in server.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanCity = city.trim();
    const cleanAddress = address.trim();

    if (cleanName.length < 2) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (
      cleanEmail === 'admin@carenest.com.np' ||
      cleanEmail === 'admin@carenest.np'
    ) {
      setErrorMessage(
        'This email address cannot be used for shopper registration.'
      );
      return;
    }
    const digits = cleanPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setErrorMessage('Please enter a valid 10-digit Nepal mobile number.');
      return;
    }
    if (!cleanCity) {
      setErrorMessage(
        'Please select or type your Nepal city, municipality, or district.'
      );
      return;
    }
    if (cleanAddress.length < 5) {
      setErrorMessage(
        'Please provide your ward, tole, or street delivery address.'
      );
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setErrorMessage('Please accept the CareNest Terms & Privacy Policy.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/shopper/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          city: cleanCity,
          address: cleanAddress,
          password,
        }),
      });
      const { isJson, data } = await parseAuthResponse<{
        profile?: ShopperProfile;
        token?: string;
        error?: string;
      }>(res);
      if (res.status === 404 || res.status === 405 || !isJson) {
        setErrorMessage(
          `CareNest registration API (/api/auth/shopper/signup) is unavailable on this host (HTTP ${res.status}). Redeploy with CareNest /api backend functions enabled.`
        );
        return;
      }
      if (!res.ok || !data?.profile || !data?.token) {
        setErrorMessage(
          data?.error || 'Could not create your CareNest account.'
        );
        return;
      }
      onAuthenticated(data.profile, data.token);
      onClose();
    } catch {
      setErrorMessage('Unable to connect to CareNest registration server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shopper-auth-title"
      className="fixed inset-0 z-50 bg-[#12141C]/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-xl rounded-3xl bg-white border border-[#12141C]/15 shadow-2xl overflow-hidden my-auto">
        {/* Top Banner */}
        <div className="bg-[#153B24] text-white px-6 py-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-emerald-200 tracking-wide">
              Skin AID by CareNest · Customer Account
            </p>
            <h2
              id="shopper-auth-title"
              className="font-display text-2xl font-semibold"
            >
              {mode === 'signin'
                ? 'Welcome Back to CareNest'
                : 'Create Your CareNest Account'}
            </h2>
            <p className="text-xs text-white/75">
              {mode === 'signin'
                ? 'Track Chitwan Lab deliveries, save your AM/PM regimen, and checkout faster across Nepal.'
                : 'Register your Nepal delivery address for Express Checkout and Chitwan Lab order tracking.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-6 pt-5">
          <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#12141C]/10">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMessage(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-[#153B24] shadow-xs'
                  : 'text-[#12141C]/65 hover:text-[#12141C]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMessage(null);
              }}
              className={`min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-[#153B24] shadow-xs'
                  : 'text-[#12141C]/65 hover:text-[#12141C]'
              }`}
            >
              Sign Up (New Shopper)
            </button>
          </div>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {errorMessage && (
            <div className="mb-4 rounded-xl bg-[#9E1B24]/8 border border-[#9E1B24]/25 px-4 py-3 text-xs font-medium text-[#9E1B24]">
              {errorMessage}
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignInSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="signin-identifier"
                  className="block text-xs font-semibold text-[#12141C]/75 mb-1.5"
                >
                  Email Address or Nepal Mobile Number
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#12141C]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signin-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="you@example.com or +977 98..."
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm text-[#12141C] focus:outline-none focus:border-[#153B24]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signin-password"
                  className="block text-xs font-semibold text-[#12141C]/75 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#12141C]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="signin-password"
                    type={showLoginPw ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm text-[#12141C] focus:outline-none focus:border-[#153B24]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPw((v) => !v)}
                    aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#12141C]/50 hover:text-[#12141C] cursor-pointer"
                  >
                    {showLoginPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-[#12141C]/75 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="rounded border-[#12141C]/25 accent-[#153B24]"
                  />
                  <span>Keep me signed in on this device</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#9E1B24] hover:bg-[#82141C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>
                  {isSubmitting ? 'Signing In...' : 'Sign In to CareNest'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-center text-xs text-[#12141C]/60 pt-1">
                New to Skin AID by CareNest?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMessage(null);
                  }}
                  className="font-semibold text-[#153B24] hover:underline cursor-pointer"
                >
                  Create a free shopper account
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleSignUpSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                >
                  Full Legal Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sita Maharjan"
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="signup-email"
                    className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                  >
                    Email Address *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="sita@example.com"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    />
                  </div>
                </div>

                {/* Nepal Mobile (+977) Delivery Contact */}
                <div>
                  <label
                    htmlFor="signup-phone"
                    className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                  >
                    Nepal Mobile (+977) *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-phone"
                      type="tel"
                      required
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+977 9841000000"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label
                    htmlFor="signup-city"
                    className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                  >
                    City / District *
                  </label>
                  <NepalCityCombobox
                    id="signup-city"
                    value={city}
                    onChange={setCity}
                    required
                    placeholder="Type or select Nepal city/district"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="signup-address"
                    className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                  >
                    Delivery Street / Ward / Tole *
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-address"
                      type="text"
                      required
                      autoComplete="street-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Jhamsikhel Ward 3, Near Big Mart"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                  >
                    Create Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#12141C]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="signup-password"
                      type={showSignupPw ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 characters"
                      className="w-full min-h-[42px] pl-9 pr-10 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignupPw((v) => !v)}
                      aria-label={
                        showSignupPw ? 'Hide password' : 'Show password'
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#12141C]/50 hover:text-[#12141C] cursor-pointer"
                    >
                      {showSignupPw ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm"
                    className="block text-xs font-semibold text-[#12141C]/75 mb-1"
                  >
                    Confirm Password *
                  </label>
                  <input
                    id="signup-confirm"
                    type={showSignupPw ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#12141C]/15 bg-[#FAF8F5] text-sm"
                  />
                </div>
              </div>

              {/* Live Password Strength Indicator */}
              {password.length > 0 && (
                <div className="rounded-xl bg-[#FAF8F5] border border-[#12141C]/10 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#12141C]/70">
                      Password Strength
                    </span>
                    <span
                      className={`font-semibold ${
                        strengthScore === 3
                          ? 'text-emerald-700'
                          : strengthScore === 2
                            ? 'text-amber-700'
                            : 'text-[#9E1B24]'
                      }`}
                    >
                      {strengthScore === 3
                        ? 'Strong'
                        : strengthScore === 2
                          ? 'Moderate'
                          : 'Weak'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1, 2, 3].map((lvl) => (
                      <div
                        key={lvl}
                        className={`h-1.5 rounded-full ${
                          strengthScore >= lvl
                            ? strengthScore === 3
                              ? 'bg-emerald-600'
                              : strengthScore === 2
                                ? 'bg-amber-500'
                                : 'bg-[#9E1B24]'
                            : 'bg-[#12141C]/10'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#12141C]/65">
                    <span className="inline-flex items-center gap-1">
                      <Check
                        className={`w-3 h-3 ${
                          hasMinLen ? 'text-emerald-600' : 'text-[#12141C]/25'
                        }`}
                      />
                      8+ characters
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Check
                        className={`w-3 h-3 ${
                          hasUpperOrNum
                            ? 'text-emerald-600'
                            : 'text-[#12141C]/25'
                        }`}
                      />
                      Uppercase &amp; digit
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Check
                        className={`w-3 h-3 ${
                          hasSpecial ? 'text-emerald-600' : 'text-[#12141C]/25'
                        }`}
                      />
                      Symbol (!@#$)
                    </span>
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2.5 text-xs text-[#12141C]/70 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-[#12141C]/25 accent-[#153B24]"
                />
                <span>
                  I agree to CareNest&apos;s Customer Terms, Privacy Policy, and
                  Nepal Express Delivery notifications for Skin AID orders.
                </span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#153B24] hover:bg-[#102E1C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Creating CareNest Account...'
                    : 'Create Shopper Account'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
