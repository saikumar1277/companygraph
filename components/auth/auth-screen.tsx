"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { AuthUser } from "@/components/auth/auth-context";
import { PinInput } from "@/components/auth/pin-input";
import { Logo } from "@/components/topbar/top-bar";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;
const LAST_USERNAME_KEY = "cg:last-username";

interface AuthScreenProps {
  onSignedIn: (user: AuthUser) => void;
  /** Shown above the form, e.g. "Your session ended". */
  notice?: string;
}

function readLastUsername(): string {
  try {
    return localStorage.getItem(LAST_USERNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function AuthScreen({ onSignedIn, notice }: AuthScreenProps) {
  const [mode, setMode] = useState<Mode>("signin");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // After wrong PINs the server makes this account wait: when the next try is allowed (ms).
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const usernameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLInputElement | null>(null);
  // Set when a request fails: the boxes are disabled while it runs, so focus can
  // only move back to the first PIN box once they're enabled again.
  const refocusPin = useRef(false);

  const secondsLeft = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;
  const waiting = mode === "signin" && secondsLeft > 0;

  // Tick the countdown; when it ends, clear the message and let the user type again.
  useEffect(() => {
    if (!waitUntil) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= waitUntil) {
        setWaitUntil(null);
        setError(null);
        refocusPin.current = true;
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [waitUntil]);

  useEffect(() => {
    if (busy || waiting || !refocusPin.current) return;
    refocusPin.current = false;
    pinRef.current?.focus();
  }, [busy, waiting]);

  const clearWait = () => {
    setWaitUntil(null);
    setError(null);
  };

  // Remember the last username on this device so signing in is just the PIN.
  useEffect(() => {
    const last = readLastUsername();
    if (last) {
      setUsername(last);
      pinRef.current?.focus();
    } else {
      usernameRef.current?.focus();
    }
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    clearWait();
    setPin("");
    setConfirm("");
    if (next === "signup") setUsername("");
    setTimeout(() => (next === "signup" || !username ? usernameRef.current : pinRef.current)?.focus(), 0);
  };

  const submit = async (pinValue = pin, confirmValue = confirm) => {
    if (busy || waiting) return;
    const name = username.trim();
    if (!USERNAME_RE.test(name)) {
      setError("Usernames are 3–20 characters: letters, numbers, dots, dashes or underscores");
      usernameRef.current?.focus();
      return;
    }
    if (pinValue.length !== 4) {
      setError("Enter your 4-digit PIN");
      pinRef.current?.focus();
      return;
    }
    if (mode === "signup" && confirmValue !== pinValue) {
      setError(confirmValue.length < 4 ? "Enter the PIN again to confirm it" : "The two PINs don't match");
      setConfirm("");
      confirmRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const path = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const { user } = await api<{ user: AuthUser }>(path, "POST", { username: name, pin: pinValue });
      try {
        localStorage.setItem(LAST_USERNAME_KEY, user.username);
      } catch {
        /* private mode */
      }
      onSignedIn(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      const retryAfter = err instanceof ApiError ? Number(err.body.retryAfterSeconds) : 0;
      if (mode === "signin" && retryAfter > 0) {
        const t = Date.now();
        setNow(t);
        setWaitUntil(t + retryAfter * 1000);
      }
      setPin("");
      setConfirm("");
      refocusPin.current = true;
    } finally {
      setBusy(false);
    }
  };

  const signup = mode === "signup";

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#151619] px-4 py-10 text-zinc-200">
      <div className="w-full max-w-[360px]">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <Logo className="size-9" />
          <div>
            <h1 className="text-[17px] font-semibold tracking-tight text-zinc-100">CompanyGraph</h1>
            <p className="mt-1 text-[12.5px] text-zinc-500">Your job search, mapped.</p>
          </div>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#1a1b1f] p-5 shadow-2xl shadow-black/40">
          <div role="tablist" aria-label="Account" className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-black/25 p-1">
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={cn(
                  "h-8 rounded-md text-[12.5px] font-medium transition-colors",
                  mode === m ? "bg-white/10 text-zinc-100" : "text-zinc-500 hover:text-zinc-300",
                )}
              >
                {m === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>

          {notice && !error && <p className="mb-4 rounded-md bg-white/4 px-3 py-2 text-[12px] text-zinc-400">{notice}</p>}

          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="auth-username" className="text-[11.5px] text-zinc-500">
                Username
              </label>
              <input
                ref={usernameRef}
                id="auth-username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  // The wait belongs to the account that was tried, not to a different username.
                  clearWait();
                }}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={20}
                placeholder={signup ? "Pick a username" : "Your username"}
                disabled={busy}
                className="h-10 w-full rounded-lg border border-white/10 bg-white/3 px-3 text-[14px] text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-white/30 focus:bg-white/5"
              />
              {signup && <p className="text-[11px] text-zinc-600">3–20 letters, numbers, dots, dashes or underscores.</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-pin" className="text-[11.5px] text-zinc-500">
                {signup ? "Choose a 4-digit PIN" : "4-digit PIN"}
              </label>
              <PinInput
                id="auth-pin"
                label="PIN"
                value={pin}
                inputRef={pinRef}
                disabled={busy || waiting}
                invalid={Boolean(error)}
                onChange={(v) => {
                  setPin(v);
                  setError(null);
                }}
                onComplete={(v) => {
                  if (signup) setTimeout(() => confirmRef.current?.focus(), 0);
                  else void submit(v);
                }}
              />
            </div>

            {signup && (
              <div className="space-y-1.5">
                <label htmlFor="auth-pin-confirm" className="text-[11.5px] text-zinc-500">
                  Confirm PIN
                </label>
                <PinInput
                  id="auth-pin-confirm"
                  label="Confirm PIN"
                  value={confirm}
                  inputRef={confirmRef}
                  disabled={busy}
                  onChange={(v) => {
                    setConfirm(v);
                    setError(null);
                  }}
                  onComplete={(v) => void submit(pin, v)}
                />
              </div>
            )}

            <div aria-live="polite" className={cn("text-[12px] text-red-400", !error && "hidden")}>
              {waiting && error ? `${error.replace(/ Try again in .*$/, "")} Try again in ${formatCountdown(secondsLeft)}.` : error}
            </div>

            <button
              type="submit"
              disabled={busy || waiting}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-zinc-100 text-[13px] font-medium text-zinc-900 transition-colors hover:bg-white disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {signup ? "Create account" : waiting ? `Try again in ${formatCountdown(secondsLeft)}` : "Sign in"}
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-[11.5px] leading-relaxed text-zinc-600">
          {signup
            ? "There's no email recovery, so remember your PIN. Each wrong PIN after the first adds a wait before the next try, doubling every time."
            : "Your companies are saved to your account and sync across devices."}
        </p>
      </div>
    </div>
  );
}

/** 75 → "1:15", 3725 → "1:02:05". */
function formatCountdown(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
