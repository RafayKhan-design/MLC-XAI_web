import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as authService from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastClassification, setLastClassification] = useState(null);

  const refreshSession = useCallback(async () => {
    const res = await authService.checkSession();
    if (res.authenticated) {
      setUser(res.user);
    } else {
      setUser(null);
    }
    setLoading(false);
    return res;
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (credentials) => {
    const loggedInUser = await authService.login(credentials);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const signup = useCallback(async (payload) => {
    return authService.signup(payload);
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    setLastClassification(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isResearcher: Boolean(user?.isResearcher),
        login,
        signup,
        logout,
        refreshSession,
        lastClassification,
        setLastClassification,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
