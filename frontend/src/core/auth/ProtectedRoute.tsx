import React, { useEffect } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import type { ExperienceRole } from '../../types/erp';
import { useAuth } from './AuthContext';
import { resolveExperienceForUser } from './authTypes';

interface ProtectedRouteProps {
  requiredExperience: Exclude<ExperienceRole, 'public' | 'login'>;
  onNavigateRole: (role: ExperienceRole) => void;
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  requiredExperience,
  onNavigateRole,
  children,
}) => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const userExperience = resolveExperienceForUser(user);

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !user || user.mustChangePassword)) {
      onNavigateRole('login');
    }
  }, [isLoading, isAuthenticated, user, onNavigateRole]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1220] flex items-center justify-center p-6">
        <div className="bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-5 text-sm font-medium text-[#1E396A] dark:text-slate-100">
          Verifying authenticated workspace session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user || user.mustChangePassword) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1220] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
          <div className="mx-auto h-11 w-11 rounded-full bg-[#1E396A]/10 text-[#1E396A] dark:text-sky-300 flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-[#1E396A] dark:text-white">
            Authentication Required
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Please sign in with your eClinic ERP account to open this workspace.
          </p>
          <button
            type="button"
            onClick={() => onNavigateRole('login')}
            className="w-full py-2.5 rounded-lg bg-[#1E396A] hover:bg-[#162b52] text-white text-xs font-semibold"
          >
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  if (userExperience !== requiredExperience) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1220] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#111B2E] border border-red-200 dark:border-red-900/70 rounded-xl p-6 text-center space-y-4">
          <div className="mx-auto h-11 w-11 rounded-full bg-red-50 dark:bg-red-950/60 text-[#DC2626] dark:text-red-400 flex items-center justify-center">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-[#1E396A] dark:text-white">
            Tenant Isolation Access Denied
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Your signed-in account ({user.email}) is scoped strictly to your authorized organization
            workspace and cannot open another tenant portal.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateRole(userExperience)}
              className="flex-1 py-2.5 rounded-lg bg-[#1E396A] hover:bg-[#162b52] text-white text-xs font-semibold"
            >
              Open My Workspace
            </button>
            <button
              type="button"
              onClick={() => onNavigateRole('public')}
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
