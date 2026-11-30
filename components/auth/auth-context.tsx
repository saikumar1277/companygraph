"use client";

import { createContext, useContext } from "react";

export interface AuthUser {
  id: string;
  username: string;
}

interface AuthValue {
  user: AuthUser;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export const AuthProvider = AuthContext.Provider;

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthGate>");
  return value;
}
