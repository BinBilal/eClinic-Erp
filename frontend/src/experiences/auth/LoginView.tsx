import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Globe,
  Info,
  KeyRound,
  Lock,
  Shield,
  Store,
  Warehouse,
} from 'lucide-react';
import { Logo } from '../../components/ui/Logo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { ApiError } from '../../core/api/apiClient';
import { useAuth } from '../../core/auth/AuthContext';
import { resolveExperienceForUser } from '../../core/auth/authTypes';
import { ExperienceRole } from '../../types/erp';

interface LoginViewProps {
  onAuthenticate: (role: ExperienceRole) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onAuthenticate }) => {
  const {
    user,
    isAuthenticated,
    login,
    completeFirstLogin,
    logout,
    sessionNotice,
    clearSessionNotice,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Mandatory first-login password change flow
  const [pendingChangeEmail, setPendingChangeEmail] = useState<string | null>(null);
  const [currentTempPassword, setCurrentTempPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (isAuthenticated && user && user.mustChangePassword && !pendingChangeEmail) {
      setPendingChangeEmail(user.email);
    }
  }, [isAuthenticated, user, pendingChangeEmail]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    clearSessionNotice();

    if (!email.trim() || !password) {
      setError('Please enter both your work email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await login(email.trim(), password);
      if (response.mustChangePassword || response.user.mustChangePassword) {
        setPendingChangeEmail(response.user.email);
        setCurrentTempPassword(password);
        setPassword('');
        return;
      }

      const targetExperience = resolveExperienceForUser(response.user);
      if (!targetExperience) {
        setError(
          'Your account does not have an assigned platform or tenant workspace role. Contact MI’AH ICT Support.'
        );
        return;
      }
      onAuthenticate(targetExperience);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Unable to reach the authentication service. Verify your API connection and try again.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirstLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const effectiveCurrent = currentTempPassword || password;
    if (!effectiveCurrent) {
      setError('Please enter your temporary current password.');
      return;
    }
    if (newPassword.length < 10) {
      setError(
        'New password must be at least 10 characters and include uppercase, lowercase, digit, and special character.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const updatedUser = await completeFirstLogin(effectiveCurrent, newPassword);
      const targetExperience = resolveExperienceForUser(updatedUser);
      if (!targetExperience) {
        setError('Password updated, but no authorized workspace could be resolved for your user.');
        return;
      }
      setPendingChangeEmail(null);
      setCurrentTempPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onAuthenticate(targetExperience);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to update initial password.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelFirstLogin = async () => {
    setPendingChangeEmail(null);
    setCurrentTempPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    await logout();
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col justify-between">
      {/* Top Bar */}
      <header className="bg-white dark:bg-[#111B2E] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-20 sm:h-24 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onAuthenticate('public')}
          className="inline-flex items-center gap-3"
        >
          <Logo />
        </button>

        <div className="flex items-center gap-3">
          <ThemeToggle variant="pill" />
          <button
            type="button"
            onClick={() => onAuthenticate('public')}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#1E396A] dark:text-slate-100 hover:text-[#F05D21] dark:hover:text-[#F05D21] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back to Public Website</span>
            <span className="sm:hidden">Website</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-8 items-start">
          {/* Left: Production Authentication Card */}
          <div className="lg:col-span-6 bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-7 sm:p-9">
            <div className="mb-6">
              <Logo variant="auth" />
              <h1 className="mt-5 text-2xl font-bold text-[#1E396A] dark:text-white">
                {pendingChangeEmail ? 'Change Temporary Password' : 'Sign in to eClinic ERP'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                {pendingChangeEmail
                  ? 'First-login security policy requires replacing your temporary password before opening your workspace.'
                  : "Enter your organization credentials to access your eClinic by MI'AH ICT Solutions workspace."}
              </p>
            </div>

            {sessionNotice && !error && (
              <div className="mb-5 p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {error && (
              <div className="mb-5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-start gap-2 text-xs text-[#DC2626] dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {pendingChangeEmail ? (
              <form onSubmit={handleFirstLoginSubmit} className="space-y-4">
                <div className="p-3 rounded-lg bg-[#F4F6F9] dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#F05D21] shrink-0" />
                  <span>
                    Account: <span className="font-semibold">{pendingChangeEmail}</span>
                  </span>
                </div>

                {!currentTempPassword && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Temporary Current Password
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter your temporary password"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Min 10 chars, upper, lower, number & symbol"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 rounded-lg bg-[#F05D21] hover:bg-[#d94f18] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {submitting ? 'Updating Password...' : 'Save Password & Continue'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCancelFirstLogin}
                    className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Work Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="Enter your provisioned email address"
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    <span className="text-xs text-[#396BA4] dark:text-sky-400 font-medium">
                      JWT + Tenant Isolation
                    </span>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-[#1E396A] hover:bg-[#162b52] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>

          {/* Right: Authenticated Workspace Scopes Overview */}
          <div className="lg:col-span-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#1E396A] dark:text-white">
                eClinic ERP Workspaces
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sign in on the left with your provisioned account. Your JWT claims automatically route
                you into your authorized tenant or platform workspace.
              </p>
            </div>

            <div className="grid gap-3">
              <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-[#1E396A] text-white flex items-center justify-center shrink-0">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#1E396A] dark:text-white">
                    Platform Super Admin Portal
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    MI&apos;AH ICT governance, business application review, tenant onboarding, RBAC
                    policy enforcement, security events, and platform settings.
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-[#F05D21] text-white flex items-center justify-center shrink-0">
                  <Store className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#1E396A] dark:text-white">
                    Pharmacy Admin Workspace
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Tenant-isolated retail POS, expiry &amp; batch inventory, patient laboratory
                    diagnostics, finance ledger, and branch operations.
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-[#396BA4] text-white flex items-center justify-center shrink-0">
                  <Warehouse className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#1E396A] dark:text-white">
                    Pharmaceutical Admin Workspace
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Tenant-isolated wholesale warehouse zones, bulk B2B invoicing, supplier
                    procurement, receivables, and distribution finance.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onAuthenticate('public')}
                className="w-full text-left bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 rounded-xl p-4 flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-start gap-3.5">
                  <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#1E396A] dark:text-sky-300 flex items-center justify-center shrink-0">
                    <Globe className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1E396A] dark:text-white">
                      Public Website &amp; Business Application
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Submit a new Pharmacy or Pharmaceutical onboarding request or track status
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold shrink-0">
                  Visit
                </span>
              </button>
            </div>

            <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <KeyRound className="h-4 w-4 text-[#D97706] dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                First-time accounts provisioned with a temporary password are automatically guided to
                set a private password upon initial sign-in.
              </span>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E]">
        © 2026 MI&apos;AH ICT Solutions · eClinic ERP Platform
      </footer>
    </div>
  );
};
