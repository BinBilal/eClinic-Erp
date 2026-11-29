/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AuthProvider } from './core/auth/AuthContext';
import { ProtectedRoute } from './core/auth/ProtectedRoute';
import { LoginView } from './experiences/auth/LoginView';
import { PharmaceuticalDashboard } from './experiences/pharmaceutical/PharmaceuticalDashboard';
import { PharmacyDashboard } from './experiences/pharmacy/PharmacyDashboard';
import { PublicWebsite } from './experiences/public/PublicWebsite';
import { SuperAdminDashboard } from './experiences/super-admin/SuperAdminDashboard';
import { ThemeProvider } from './store/themeStore';
import { ExperienceRole } from './types/erp';

const HASH_TO_ROLE: Record<string, ExperienceRole> = {
  '#public': 'public',
  '#login': 'login',
  '#super-admin': 'super_admin',
  '#pharmacy': 'pharmacy_admin',
  '#pharmaceutical': 'pharmaceutical_admin',
};

const ROLE_TO_HASH: Record<ExperienceRole, string> = {
  public: '#public',
  login: '#login',
  super_admin: '#super-admin',
  pharmacy_admin: '#pharmacy',
  pharmaceutical_admin: '#pharmaceutical',
};

function getInitialRole(): ExperienceRole {
  const hash = window.location.hash;
  return HASH_TO_ROLE[hash] || 'public';
}

export default function App() {
  const [role, setRole] = useState<ExperienceRole>(getInitialRole);

  useEffect(() => {
    const onHashChange = () => {
      const next = HASH_TO_ROLE[window.location.hash];
      if (next) setRole(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const switchRole = useCallback((nextRole: ExperienceRole) => {
    setRole(nextRole);
    window.location.hash = ROLE_TO_HASH[nextRole];
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider onSessionRedirectToLogin={() => switchRole('login')}>
        {role === 'public' && <PublicWebsite onNavigateRole={switchRole} />}
        {role === 'login' && <LoginView onAuthenticate={switchRole} />}
        {role === 'super_admin' && (
          <ProtectedRoute requiredExperience="super_admin" onNavigateRole={switchRole}>
            <SuperAdminDashboard onNavigateRole={switchRole} />
          </ProtectedRoute>
        )}
        {role === 'pharmacy_admin' && (
          <ProtectedRoute requiredExperience="pharmacy_admin" onNavigateRole={switchRole}>
            <PharmacyDashboard onNavigateRole={switchRole} />
          </ProtectedRoute>
        )}
        {role === 'pharmaceutical_admin' && (
          <ProtectedRoute requiredExperience="pharmaceutical_admin" onNavigateRole={switchRole}>
            <PharmaceuticalDashboard onNavigateRole={switchRole} />
          </ProtectedRoute>
        )}
      </AuthProvider>
    </ThemeProvider>
  );
}
