import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onSessionExpired, tokenStorage } from '../api/apiClient';
import { identityService } from '../api/services';
import type { PermissionCode } from '../permissions/permissions';
import { hasAnyPermission, hasPermission } from '../permissions/permissions';
import type { AuthResponseDto, AuthUserDto } from './authTypes';

interface AuthContextValue {
  user: AuthUserDto | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (email: string, password: string) => Promise<AuthResponseDto>;
  completeFirstLogin: (currentPassword: string, newPassword: string) => Promise<AuthUserDto>;
  refreshProfile: () => Promise<AuthUserDto | null>;
  logout: () => Promise<void>;
  can: (permission: PermissionCode) => boolean;
  canAny: (permissions: readonly PermissionCode[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{
  onSessionRedirectToLogin?: () => void;
  children: React.ReactNode;
}> = ({ onSessionRedirectToLogin, children }) => {
  const [user, setUser] = useState<AuthUserDto | null>(() => tokenStorage.getStoredUser());
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(tokenStorage.getAccessToken()));
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onSessionExpired(() => {
      setUser(null);
      setSessionNotice('Your session has expired. Please sign in again.');
      onSessionRedirectToLogin?.();
    });
    return unsubscribe;
  }, [onSessionRedirectToLogin]);

  useEffect(() => {
    let active = true;
    const accessToken = tokenStorage.getAccessToken();
    if (!accessToken) {
      setIsLoading(false);
      return;
    }

    identityService
      .me()
      .then((me) => {
        if (active) {
          setUser(me);
        }
      })
      .catch(() => {
        if (active) {
          tokenStorage.clear();
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthResponseDto> => {
    setSessionNotice(null);
    const res = await identityService.login({
      email: email.trim(),
      password,
      deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent : 'eClinic Web',
    });
    setUser(res.user);
    return res;
  }, []);

  const refreshProfile = useCallback(async (): Promise<AuthUserDto | null> => {
    const me = await identityService.me();
    setUser(me);
    return me;
  }, []);

  const completeFirstLogin = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthUserDto> => {
      await identityService.completeFirstLogin({ currentPassword, newPassword });
      const me = await identityService.me();
      setUser(me);
      return me;
    },
    []
  );

  const logout = useCallback(async () => {
    await identityService.logout();
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: PermissionCode) => hasPermission(user?.permissions, permission),
    [user]
  );

  const canAny = useCallback(
    (permissions: readonly PermissionCode[]) => hasAnyPermission(user?.permissions, permissions),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user && tokenStorage.getAccessToken()),
        isLoading,
        sessionNotice,
        clearSessionNotice: () => setSessionNotice(null),
        login,
        completeFirstLogin,
        refreshProfile,
        logout,
        can,
        canAny,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
