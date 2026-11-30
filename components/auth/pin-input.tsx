"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

interface PinInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Called when the 4th digit is entered. */
  onComplete?: (value: string) => void;
  id: string;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Lets the parent focus the first box (e.g. after a wrong PIN). */
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

const LENGTH = 4;

/** Four single-digit boxes: auto-advance, Backspace goes back, paste fills all. */
export function PinInput({ value, onChange, onComplete, id, label, invalid, disabled, autoFocus, inputRef }: PinInputProps) {
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  // Latest value, updated synchronously: fast typing fires several keystrokes
  // before React re-renders, so the `value` prop alone would be stale.
  const current = useRef(value);
  current.current = value;
  const digits = value.padEnd(LENGTH, " ").slice(0, LENGTH).split("");

  const focusBox = (index: number) => {
    const el = boxes.current[Math.max(0, Math.min(LENGTH - 1, index))];
    el?.focus();
    el?.select();
  };

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, LENGTH);
    current.current = clean;
    onChange(clean);
    if (clean.length === LENGTH) onComplete?.(clean);
  };

  const setDigit = (index: number, digit: string) => {
    const chars = current.current.split("");
    chars[index] = digit;
    // Keep the PIN contiguous: typing into a later box fills the first empty one.
    const next = chars.join("").replace(/\s/g, "").slice(0, LENGTH);
    commit(next);
    focusBox(Math.min(next.length, LENGTH - 1));
  };

  const onKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    const value = current.current;
    if (e.key === "Backspace") {
      e.preventDefault();
      if (value.length > index) commit(value.slice(0, index) + value.slice(index + 1));
      else if (index > 0) {
        commit(value.slice(0, index - 1));
        focusBox(index - 1);
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focusBox(index + 1);
    } else if (/^\d$/.test(e.key)) {
      e.preventDefault();
      setDigit(Math.min(index, value.length), e.key);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    commit(pasted);
    focusBox(Math.min(pasted.length, LENGTH - 1));
  };

  return (
    <div role="group" aria-label={label} className="flex gap-2">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
            if (i === 0 && inputRef) inputRef.current = el;
          }}
          id={i === 0 ? id : undefined}
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={1}
          aria-label={`${label} digit ${i + 1}`}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          value={d.trim()}
          onKeyDown={(e) => onKeyDown(i, e)}
          onBeforeInput={(e) => {
            // Text inserted in one go (autofill, "code from Messages", password managers):
            // spread it across the boxes like a paste.
            const data = (e.nativeEvent as InputEvent).data ?? "";
            const digitsIn = data.replace(/\D/g, "");
            if (!data) return;
            e.preventDefault();
            if (!digitsIn) return;
            const start = Math.min(i, current.current.length);
            const next = (current.current.slice(0, start) + digitsIn).slice(0, LENGTH);
            commit(next);
            focusBox(Math.min(next.length, LENGTH - 1));
          }}
          onChange={(e) => {
            // Mobile keyboards may not fire keydown with the digit: handle input too.
            const digit = e.target.value.replace(/\D/g, "").slice(-1);
            if (digit) setDigit(Math.min(i, current.current.length), digit);
          }}
          onPaste={onPaste}
          onFocus={(e) => e.target.select()}
          className={cn(
            "size-12 rounded-lg border bg-white/3 text-center text-[20px] font-semibold text-zinc-100 caret-transparent outline-none transition-colors",
            "border-white/10 focus:border-white/30 focus:bg-white/5 disabled:opacity-50",
            invalid && "border-red-500/50",
          )}
        />
      ))}
    </div>
  );
}
