"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, ApiError, onUnauthorized } from "@/lib/api";
import { closeUserDb, openUserDb } from "@/lib/db";
import { hasSynced, pullChanges } from "@/lib/sync";
import { AuthProvider, type AuthUser } from "@/components/auth/auth-context";
import { AuthScreen } from "@/components/auth/auth-screen";
import { CompanyGraphApp } from "@/components/app/company-graph-app";
import { Logo } from "@/components/topbar/top-bar";

type State =
  | { status: "checking" }
  | { status: "signedOut"; notice?: string }
  | { status: "loading"; user: AuthUser }
  | { status: "ready"; user: AuthUser }
  | { status: "error"; message: string };

const SYNC_INTERVAL_MS = 2 * 60 * 1000;

/**
 * Decides what to show: the sign-in screen, a loading screen while the first
 * sync downloads the account, or the app. Also keeps the cache in sync.
 */
export function AuthGate() {
  const [state, setState] = useState<State>({ status: "checking" });
  const syncErrorShown = useRef(false);

  const sync = useCallback(async (quiet: boolean) => {
    try {
      await pullChanges();
      syncErrorShown.current = false;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return; // handled by onUnauthorized
      if (quiet || syncErrorShown.current) return;
      syncErrorShown.current = true;
      toast.error("Couldn't sync with the server", { description: err instanceof Error ? err.message : undefined });
    }
  }, []);

  const enter = useCallback(
    async (user: AuthUser) => {
      openUserDb(user.id);
      if (await hasSynced()) {
        // This device has the account cached: show it now, refresh in the background.
        setState({ status: "ready", user });
        void sync(false);
        return;
      }
      setState({ status: "loading", user });
      await sync(false);
      setState({ status: "ready", user });
    },
    [sync],
  );

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", "POST").catch(() => undefined);
    // Remove this account's cached companies from the browser.
    await closeUserDb(true);
    setState({ status: "signedOut" });
  }, []);

  // Who is signed in?
  useEffect(() => {
    let cancelled = false;
    api<{ user: AuthUser }>("/api/auth/me")
      .then(({ user }) => !cancelled && void enter(user))
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) setState({ status: "signedOut" });
        else setState({ status: "error", message: err instanceof Error ? err.message : "Couldn't reach the server" });
      });
    return () => {
      cancelled = true;
    };
  }, [enter]);

  // Session expired or revoked while using the app.
  useEffect(() => {
    onUnauthorized(() => {
      void closeUserDb(false);
      setState((s) => (s.status === "signedOut" ? s : { status: "signedOut", notice: "Your session ended. Please sign in again." }));
    });
    return () => onUnauthorized(null);
  }, []);

  // Keep in sync with other devices: on focus, when the tab becomes visible, and every 2 minutes.
  const ready = state.status === "ready";
  useEffect(() => {
    if (!ready) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void sync(true);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, SYNC_INTERVAL_MS);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      clearInterval(timer);
    };
  }, [ready, sync]);

  switch (state.status) {
    case "checking":
      return <Splash />;
    case "loading":
      return <Splash text="Loading your companies…" />;
    case "error":
      return (
        <Splash text={state.message}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 h-8 rounded-md border border-white/10 px-3 text-[12.5px] text-zinc-300 hover:bg-white/5"
          >
            Try again
          </button>
        </Splash>
      );
    case "signedOut":
      return <AuthScreen notice={state.notice} onSignedIn={(user) => void enter(user)} />;
    case "ready":
      return (
        <AuthProvider value={{ user: state.user, signOut: () => void signOut() }}>
          <CompanyGraphApp key={state.user.id} />
        </AuthProvider>
      );
  }
}

function Splash({ text, children }: { text?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#151619] px-6 text-center">
      <Logo className="size-8 animate-pulse" />
      {text && <p className="mt-4 max-w-sm text-[12.5px] text-zinc-500">{text}</p>}
      {children}
    </div>
  );
}
