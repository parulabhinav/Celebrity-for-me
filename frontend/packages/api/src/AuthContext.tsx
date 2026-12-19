'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  apiClient,
  clearStoredTokens,
  getStoredTokens,
  onAuthSessionExpired,
  setStoredTokens,
} from './apiClient';

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  roles: string[];
}

interface LoginResponseData {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: string;
  user: AuthUser;
}

interface RegisterResponseData {
  user: AuthUser;
}

interface MeResponseData {
  user: AuthUser;
}

export type ExpectedLoginRole = 'customer' | 'celebrity' | 'manager' | 'admin';

export interface LoginInput {
  email: string;
  password: string;
  expectedRole?: ExpectedLoginRole;
  totpCode?: string;
  deviceName?: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  name?: string;
}

export interface CompleteRegistrationOtpInput {
  email: string;
  registrationToken: string;
  password: string;
  confirmPassword: string;
  name?: string;
  deviceName?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  completeEmailRegistration: (input: CompleteRegistrationOtpInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const { accessToken, refreshToken } = getStoredTokens();
    if (!accessToken && !refreshToken) {
      setUser(null);
      return null;
    }

    try {
      const res = await apiClient.get<MeResponseData>('/api/v1/users/me');
      setUser(res.data.user);
      return res.data.user;
    } catch {
      clearStoredTokens();
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function hydrate() {
      await refreshUser();
      if (mounted) {
        setIsLoading(false);
      }
    }

    hydrate();

    const unsubscribe = onAuthSessionExpired(() => {
      setUser(null);
      queryClient.clear();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [queryClient, refreshUser]);

  const login = useCallback(async (input: LoginInput): Promise<AuthUser> => {
    const res = await apiClient.post<LoginResponseData>(
      '/api/v1/auth/login',
      {
        email: input.email,
        password: input.password,
        ...(input.expectedRole ? { expectedRole: input.expectedRole } : {}),
        ...(input.totpCode ? { totpCode: input.totpCode } : {}),
        ...(input.deviceName ? { deviceName: input.deviceName } : {}),
      },
      { skipAuth: true },
    );

    setStoredTokens(res.data.accessToken, res.data.refreshToken);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<AuthUser> => {
      await apiClient.post<RegisterResponseData>(
        '/api/v1/auth/register',
        {
          email: input.email,
          password: input.password,
          ...(input.name ? { name: input.name } : {}),
        },
        { skipAuth: true },
      );

      return login({ email: input.email, password: input.password });
    },
    [login],
  );

  const completeEmailRegistration = useCallback(
    async (input: CompleteRegistrationOtpInput): Promise<AuthUser> => {
      const res = await apiClient.post<LoginResponseData>(
        '/api/v1/auth/register/complete',
        input,
        { skipAuth: true },
      );

      setStoredTokens(res.data.accessToken, res.data.refreshToken);
      setUser(res.data.user);
      return res.data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await apiClient.post('/api/v1/auth/logout', refreshToken ? { refreshToken } : {});
    } catch {
      // Ignore network/token errors on logout; always clear client state
    } finally {
      clearStoredTokens();
      setUser(null);
      queryClient.clear();
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        login,
        register,
        completeEmailRegistration,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
