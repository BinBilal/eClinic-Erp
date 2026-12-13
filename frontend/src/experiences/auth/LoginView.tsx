import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
} from 'lucide-react';
import { Logo } from '../../components/ui/Logo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { ApiError } from '../../core/api/apiClient';
import { useAuth } from '../../core/auth/AuthContext';
import { resolveExperienceForUser } from '../../core/auth/authTypes';
import { ExperienceRole } from '../../types/erp';
import { mapLoginErrorMessage, validateLoginFields } from './loginValidation';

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
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Mandatory first-login password change flow
  const [pendingChangeEmail, setPendingChangeEmail] = useState<string | null>(null);
  const [currentTempPassword, setCurrentTempPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentTempPassword, setShowCurrentTempPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user && user.mustChangePassword && !pendingChangeEmail) {
      setPendingChangeEmail(user.email);
    }
  }, [isAuthenticated, user, pendingChangeEmail]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError('');
    setEmailError('');
    setPasswordError('');
    clearSessionNotice();

    const fieldErrors = validateLoginFields(email, password);
    if (fieldErrors.emailError || fieldErrors.passwordError) {
      setEmailError(fieldErrors.emailError ?? '');
      setPasswordError(fieldErrors.passwordError ?? '');
      return;
    }

    setSubmitting(true);
    try {
      const response = await login(email.trim(), password);
      if (response.mustChangePassword || response.user.mustChangePassword) {
        setPendingChangeEmail(response.user.email);
        setCurrentTempPassword(password);
        setPassword('');
        setShowPassword(false);
        return;
      }

      const targetExperience = resolveExperienceForUser(response.user);
      if (!targetExperience || targetExperience === 'login' || targetExperience === 'public') {
        setError(
          'Your account does not have an assigned platform or tenant workspace role. Contact MI’AH ICT Support.'
        );
        return;
      }
      onAuthenticate(targetExperience);
    } catch (err) {
      setError(mapLoginErrorMessage(err));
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
    setShowCurrentTempPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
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
        <div className="w-full max-w-md bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-7 sm:p-9 shadow-sm">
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
                  <label
                    htmlFor="first-login-temp-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Temporary Current Password
                  </label>
                  <div className="relative">
                    <input
                      id="first-login-temp-password"
                      type={showCurrentTempPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter your temporary password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentTempPassword((prev) => !prev)}
                      aria-label={showCurrentTempPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                    >
                      {showCurrentTempPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="first-login-new-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="first-login-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Min 10 chars, upper, lower, number & symbol"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="first-login-confirm-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="first-login-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-[#0D1628] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#396BA4]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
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
            <form onSubmit={handleLogin} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError('');
                    if (error) setError('');
                  }}
                  autoComplete="email"
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'login-email-error' : undefined}
                  placeholder="Enter your email address"
                  className={`w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#0D1628] border rounded-lg focus:outline-none ${
                    emailError
                      ? 'border-[#DC2626] dark:border-red-500 focus:border-[#DC2626]'
                      : 'border-slate-300 dark:border-slate-700 focus:border-[#396BA4]'
                  }`}
                />
                {emailError && (
                  <p
                    id="login-email-error"
                    role="alert"
                    className="mt-1.5 text-xs text-[#DC2626] dark:text-red-400"
                  >
                    {emailError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                      if (error) setError('');
                    }}
                    autoComplete="current-password"
                    aria-invalid={Boolean(passwordError)}
                    aria-describedby={passwordError ? 'login-password-error' : undefined}
                    placeholder="Enter your password"
                    className={`w-full pl-10 pr-10 py-2.5 text-sm bg-white dark:bg-[#0D1628] border rounded-lg focus:outline-none ${
                      passwordError
                        ? 'border-[#DC2626] dark:border-red-500 focus:border-[#DC2626]'
                        : 'border-slate-300 dark:border-slate-700 focus:border-[#396BA4]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {passwordError && (
                  <p
                    id="login-password-error"
                    role="alert"
                    className="mt-1.5 text-xs text-[#DC2626] dark:text-red-400"
                  >
                    {passwordError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-[#1E396A] hover:bg-[#162b52] disabled:opacity-60 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Signing In...' : 'Login'}</span>
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="py-4 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E]">
        © 2026 MI&apos;AH ICT Solutions · eClinic ERP Platform
      </footer>
    </div>
  );
};
