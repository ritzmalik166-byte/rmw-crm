'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api';

const AuthContext = createContext(null);
const PUBLIC_PATHS = ['/login', '/register', '/complete-profile', '/forgot-password', '/reset-password'];

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.some((p) => pathname?.startsWith(p));

  const { data: me, isLoading, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: () => api('/auth/me'),
    enabled: !isPublic,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    const onUnauthorized = (e) => {
      qc.clear();
      if (e?.detail?.errorCode === 'SESSION_REPLACED') {
        try { sessionStorage.setItem('crm:signedOutReason', e.detail.message || ''); } catch { /* storage blocked */ }
      }
      if (!PUBLIC_PATHS.some((p) => window.location.pathname.startsWith(p))) {
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      }
    };
    window.addEventListener('crm:unauthorized', onUnauthorized);
    return () => window.removeEventListener('crm:unauthorized', onUnauthorized);
  }, [qc, router]);

  const [loggingOut, setLoggingOut] = useState(false);
  const logout = useCallback(async () => {
    setLoggingOut(true);
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* session may already be gone */ }
    qc.clear();
    router.replace('/login');
  }, [qc, router]);

  useEffect(() => { if (isPublic) setLoggingOut(false); }, [isPublic]);

  const value = useMemo(() => {
    const perms = new Set(me?.permissions || []);
    return {
      me: me || null,
      loading: !isPublic && isLoading,
      can: (...p) => p.every((x) => perms.has(x)),
      canAny: (...p) => p.some((x) => perms.has(x)),
      refetch,
      logout,
      loggingOut,
    };
  }, [me, isLoading, isPublic, refetch, logout, loggingOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
