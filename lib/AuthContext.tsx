import React, { createContext, useContext, useEffect, useState } from 'react';
import { APP_NAME } from './config';
import { loadToken, saveToken, clearToken, checkIsAdmin, logout as apiLogout } from './api';

export type AuthContextValue = {
  token: string | null;
  email: string | null;
  fullName: string | null;
  isAdmin: boolean;
  initializing: boolean;
  setSession: (token: string, email: string, isAdmin: boolean, fullName?: string | null) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    (async () => {
      const { token: storedToken, email: storedEmail, fullName: storedFullName } = await loadToken();
      if (storedEmail) {
        setEmail(storedEmail);
      }
      if (storedFullName) {
        setFullName(storedFullName);
      }
      if (storedToken) {
        // Validate token by making a simple API call
        try {
          const admin = await checkIsAdmin(storedToken);
          setToken(storedToken);
          setIsAdmin(admin);
        } catch (error) {
          // Token is invalid or refresh failed, clear everything
          await clearToken();
          await apiLogout();
          // Don't set token, user will be redirected to login by auth check in pages
        }
      }
      setInitializing(false);
    })();
  }, []);

  const setSession = async (
    newToken: string,
    newEmail: string,
    admin: boolean,
    newFullName?: string | null,
  ) => {
    setToken(newToken);
    setEmail(newEmail);
    setIsAdmin(admin);
    if (newFullName != null) {
      setFullName(newFullName);
    }
    await saveToken(newToken, newEmail, newFullName);
  };

  const logout = async () => {
    setToken(null);
    setFullName(null);
    setIsAdmin(false);
    await clearToken();
    await apiLogout(); // Call backend logout to clear refresh token cookie
  };

  return (
    <AuthContext.Provider
      value={{ token, email, fullName, isAdmin, initializing, setSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error(`${APP_NAME}: useAuth must be used within AuthProvider`);
  return ctx;
};
