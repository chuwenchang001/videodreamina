"use client";

// 客户端登录态上下文 + 登录弹窗的开关。useAuth() 暴露 user / 登录守卫 / 登出。
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AuthModal from "../../app/_components/AuthModal";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  openLogin: () => void;
  closeLogin: () => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  /** 登录守卫:已登录返回 true;否则弹登录框并返回 false。 */
  ensureAuth: () => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/session", { cache: "no-store" });
      const j = await r.json();
      setUser(j.user ?? null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }, []);

  const openLogin = useCallback(() => setLoginOpen(true), []);
  const closeLogin = useCallback(() => setLoginOpen(false), []);
  const ensureAuth = useCallback(() => {
    if (user) return true;
    setLoginOpen(true);
    return false;
  }, [user]);

  const value = useMemo(
    () => ({ user, loading, openLogin, closeLogin, logout, refresh, ensureAuth }),
    [user, loading, openLogin, closeLogin, logout, refresh, ensureAuth]
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <AuthModal
        open={loginOpen}
        onClose={closeLogin}
        onSuccess={async () => { await refresh(); setLoginOpen(false); }}
      />
    </Ctx.Provider>
  );
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within <AuthProvider>");
  return v;
}
