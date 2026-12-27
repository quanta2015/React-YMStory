import React, { createContext, useContext, useEffect, useState } from "react";
import client, { TOKEN_KEY, USER_KEY } from "../api/client";

const AuthContext = createContext(null);

export function getHomePathByRole(role) {
  if (role === "admin") return "/admin/scores";
  if (role === "teacher") return "/teacher";
  if (role === "student") return "/student";
  return "/login";
}

function requireUser(value) {
  if (!value || typeof value !== "object" ||
      !["student", "teacher", "admin"].includes(value.role)) {
    throw new Error("登录服务返回的用户信息不完整，请刷新页面后重试");
  }
  return value;
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let active = true;
    client
      .get("/auth/me")
      .then((res) => {
        if (!active) return;
        const currentUser = requireUser(res.data?.user);
        setUser(currentUser);
        localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        setToken("");
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const login = async (username, password) => {
    const res = await client.post("/auth/login", { username, password });
    const { token: nextToken, user: nextUser } = res.data || {};
    requireUser(nextUser);
    if (typeof nextToken !== "string" || !nextToken.trim()) {
      throw new Error("登录服务未返回有效凭证，请刷新页面后重试");
    }
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    return nextUser;
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken("");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
