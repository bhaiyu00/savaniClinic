'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, extractErrorMessage, setInMemoryAuthToken } from '../lib/api';
import type { UserDTO } from '../shared/types';

interface BootstrapPayload {
  doctorName: string;
  doctorEmail: string;
  doctorPassword: string;
  qualification?: string;
  registrationNumber?: string;
  receptionistName?: string;
  receptionistEmail?: string;
  receptionistPassword?: string;
}

interface AuthContextValue {
  user: UserDTO | null;
  token: string | null;
  loading: boolean;
  initialized: boolean | null;
  configurationError: string | null;
  login: (email: string, password: string) => Promise<UserDTO>;
  bootstrap: (payload: BootstrapPayload) => Promise<UserDTO>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [configurationError, setConfigurationError] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    setConfigurationError(null);
    try {
      const bootRes = await api.get<{ initialized: boolean }>('/auth/bootstrap-status');
      setInitialized(bootRes.data.initialized);

      if (bootRes.data.initialized) {
        try {
          const meRes = await api.get<{ user: UserDTO; token: string }>('/auth/me');
          setUser(meRes.data.user);
          setToken(meRes.data.token);
          setInMemoryAuthToken(meRes.data.token);
        } catch {
          setUser(null);
          setToken(null);
          setInMemoryAuthToken(null);
        }
      } else {
        setUser(null);
        setToken(null);
        setInMemoryAuthToken(null);
      }
    } catch (error) {
      setUser(null);
      setToken(null);
      setInMemoryAuthToken(null);
      setInitialized(null);
      setConfigurationError(extractErrorMessage(error, 'Could not check clinic configuration.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string): Promise<UserDTO> => {
    const res = await api.post<{ user: UserDTO; token: string }>('/auth/login', { email, password });
    setUser(res.data.user);
    setToken(res.data.token);
    setInMemoryAuthToken(res.data.token);
    setInitialized(true);
    return res.data.user;
  }, []);

  const bootstrap = useCallback(async (payload: BootstrapPayload): Promise<UserDTO> => {
    const res = await api.post<{ user: UserDTO; token: string }>('/auth/bootstrap', payload);
    setUser(res.data.user);
    setToken(res.data.token);
    setInMemoryAuthToken(res.data.token);
    setInitialized(true);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network failure on logout
    }
    setUser(null);
    setToken(null);
    setInMemoryAuthToken(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, token, loading, initialized, configurationError, login, bootstrap, logout, refreshSession }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
