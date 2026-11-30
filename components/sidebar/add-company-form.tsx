"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Plus, Sparkles, X } from "lucide-react";
import type { Company, CompanyInput, EditableField } from "@/types/company";
import { addCompany, DuplicateCompanyError, findByDomain, ValidationError } from "@/lib/db";
import { normalizeDomain } from "@/lib/url";
import { emptyInput, nameFromDomain, validateInput } from "@/lib/validation";
import { fetchCompanyDetails, type LookupResult } from "@/lib/enrich/client";
import { describeFields, planFill, type EnrichField, type EnrichPatch } from "@/lib/enrich/merge";
import { STATUS_META } from "@/lib/constants";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  CompanyFields,
  Field,
  inputClass,
  type FieldErrors,
  type FieldSuggestions,
} from "@/components/sidebar/company-fields";
import { StatusPicker } from "@/components/sidebar/status-picker";
import { CompanyLogo } from "@/components/company-logo";
import { cn } from "@/lib/utils";

export interface AddPrefill {
  website: string;
  /** Set when the pasted link was a careers page. */
  careersUrl?: string;
  nonce: number;
}

interface AddCompanyFormProps {
  suggestions: FieldSuggestions;
  /**
   * Called after the company is saved. `pendingLookup` is set when the details
   * lookup hadn't finished yet; the caller applies it to the saved record.
   */
  onCreated: (company: Company, pendingLookup: Promise<LookupResult> | null) => void;
  onOpenExisting: (id: string) => void;
  onCancel: () => void;
  /** Bumps to re-focus the website input when "Add" is pressed again. */
  focusNonce: number;
  /** Website to start with (e.g. a pasted link). */
  prefill: AddPrefill | null;
}

type LookupState =
  | { state: "idle" }
  | { state: "loading"; domain: string }
  | { state: "done"; domain: string; filled: EnrichField[]; logoUrl: string }
  | { state: "failed"; domain: string; error: string };

interface ActiveLookup {
  domain: string;
  controller: AbortController;
  promise: Promise<LookupResult>;
  settled: boolean;
  /** Set when the form was submitted mid-lookup and the caller took over. */
  handedOff: boolean;
}

const LOOKUP_DELAY = 600;
// Fields shown under "More details": expand it when the lookup fills any of them.
const DETAIL_FIELDS: readonly EnrichField[] = ["notes", "careersUrl", "linkedinUrl", "industry", "location", "size"];

export function AddCompanyForm({ suggestions, onCreated, onOpenExisting, onCancel, focusNonce, prefill }: AddCompanyFormProps) {
  const [draft, setDraft] = useState<CompanyInput>(emptyInput);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [duplicate, setDuplicate] = useState<Company | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lookup, setLookup] = useState<LookupState>({ state: "idle" });
  const websiteRef = useRef<HTMLInputElement>(null);
  // Until the user types a name themselves, derive it live from the website.
  const nameTouched = useRef(false);
  // Values the last auto-fill wrote; they may be replaced while still untouched.
  const autoFilled = useRef<EnrichPatch>({});
  const active = useRef<ActiveLookup | null>(null);
  const appliedPrefill = useRef<number | null>(null);

  const domain = normalizeDomain(draft.website);
  // Latest draft for async callbacks (lookup results arrive long after render).
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  });

  useEffect(() => {
    websiteRef.current?.focus();
  }, [focusNonce]);

  const onChange = useCallback(<K extends EditableField>(field: K, value: CompanyInput[K]) => {
    // Ref bookkeeping happens here, outside the state updater: updaters must be
    // pure (StrictMode runs them twice).
    let withdraw: EnrichPatch | null = null;
    if (field === "website") {
      if (normalizeDomain(value as string) !== normalizeDomain(draftRef.current.website)) {
        // The site changed: withdraw details that came from the previous site,
        // unless the user has edited them since.
        withdraw = autoFilled.current;
        autoFilled.current = {};
      }
    } else if (field in autoFilled.current) {
      // A user edit makes the field theirs.
      const { [field as EnrichField]: _owned, ...rest } = autoFilled.current;
      void _owned;
      autoFilled.current = rest;
    }

    setDraft((d) => {
      const next = { ...d, [field]: value };
      if (withdraw) {
        for (const [key, filled] of Object.entries(withdraw) as Array<[EnrichField, unknown]>) {
          if (key !== "name" && next[key] === filled) (next as Record<EnrichField, unknown>)[key] = "";
        }
      }
      if (field === "website" && !nameTouched.current) {
        const nextDomain = normalizeDomain(value as string);
        next.name = nextDomain ? nameFromDomain(nextDomain) : "";
      }
      return next;
    });
    setErrors((e) => {
      const cleared = e[field] ? { ...e, [field]: undefined } : e;
      return field === "website" && cleared.name ? { ...cleared, name: undefined } : cleared;
    });
    if (field === "website") setDuplicate(null);
  }, []);

  // Start with a pasted link.
  useEffect(() => {
    if (!prefill || appliedPrefill.current === prefill.nonce) return;
    appliedPrefill.current = prefill.nonce;
    onChange("website", prefill.website);
    if (prefill.careersUrl) {
      onChange("careersUrl", prefill.careersUrl);
      setExpanded(true);
    }
  }, [prefill, onChange]);

  const applyDetails = useCallback((result: LookupResult, forDomain: string) => {
    if (!result.ok) {
      setLookup({ state: "failed", domain: forDomain, error: result.error });
      return;
    }
    const base = draftRef.current;
    if (normalizeDomain(base.website) !== forDomain) return; // stale result
    const patch = planFill(base, result.details, {
      canReplaceName: !nameTouched.current,
      replaceable: autoFilled.current,
    });
    const filled = Object.keys(patch) as EnrichField[];
    autoFilled.current = { ...autoFilled.current, ...patch };
    setDraft((current) => {
      const next = { ...current };
      // Skip any field the user changed in the same instant.
      for (const field of filled) {
        if (current[field] === base[field]) (next as Record<EnrichField, unknown>)[field] = patch[field];
      }
      return next;
    });
    setLookup({ state: "done", domain: forDomain, filled, logoUrl: result.details.logoUrl ?? "" });
    if (filled.some((f) => DETAIL_FIELDS.includes(f))) setExpanded(true);
  }, []);

  // Look the company up shortly after a valid website is entered.
  useEffect(() => {
    if (!domain) {
      setLookup({ state: "idle" });
      return;
    }
    let cancelled = false;
    const website = draft.website;
    const timer = setTimeout(async () => {
      // Warn about duplicates before the user fills anything else in.
      const existing = await findByDomain(domain).catch(() => undefined);
      if (cancelled) return;
      if (existing) {
        setDuplicate(existing);
        setErrors((e) => ({ ...e, website: `${domain} is already in your graph` }));
        setLookup({ state: "idle" });
        return;
      }
      const controller = new AbortController();
      const entry: ActiveLookup = {
        domain,
        controller,
        promise: fetchCompanyDetails(website, controller.signal),
        settled: false,
        handedOff: false,
      };
      active.current = entry;
      setLookup({ state: "loading", domain });
      const result = await entry.promise;
      entry.settled = true;
      if (cancelled || entry.handedOff || (!result.ok && result.aborted)) return;
      applyDetails(result, domain);
    }, LOOKUP_DELAY);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const entry = active.current;
      if (entry && entry.domain === domain) {
        if (!entry.handedOff) entry.controller.abort();
        active.current = null;
      }
    };
    // Only the domain matters; path/query edits on the same site don't re-run the lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, applyDetails]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    const found = validateInput(draft);
    setErrors(found);
    if (Object.values(found).some(Boolean)) {
      if (found.careersUrl || found.linkedinUrl || found.contactEmail) setExpanded(true);
      return;
    }
    setSubmitting(true);
    try {
      const company = await addCompany(draft);
      // Hand an unfinished lookup to the caller so the details still land on the
      // saved record; if the lookup never started, start one for it.
      const entry = active.current;
      let pending: Promise<LookupResult> | null = null;
      if (entry && entry.domain === company.domain && !entry.settled) {
        entry.handedOff = true;
        pending = entry.promise;
      } else if (lookup.state === "idle" || (lookup.state !== "loading" && lookup.domain !== company.domain)) {
        pending = fetchCompanyDetails(company.website);
      }
      setDraft(emptyInput());
      nameTouched.current = false;
      autoFilled.current = {};
      setErrors({});
      setExpanded(false);
      setLookup({ state: "idle" });
      onCreated(company, pending);
    } catch (err) {
      if (err instanceof DuplicateCompanyError) {
        setDuplicate(err.existing ?? null);
        setErrors({ website: `${err.domain} is already in your graph` });
      } else if (err instanceof ValidationError) {
        setErrors({ website: err.message });
      } else {
        setErrors({ website: err instanceof Error && err.message ? err.message : "Could not save. Please try again." });
        console.error(err);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex h-full flex-col" noValidate>
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <h2 className="text-[13px] font-medium text-zinc-200">New company</h2>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel"
          className="rounded p-1 text-zinc-500 hover:bg-white/6 hover:text-zinc-200"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-4">
        <Field label="Website" htmlFor="add-website" error={errors.website} required>
          <Input
            ref={websiteRef}
            id="add-website"
            type="url"
            inputMode="url"
            value={draft.website}
            placeholder="acme.com — paste a link to auto-fill"
            aria-invalid={Boolean(errors.website)}
            aria-describedby="add-lookup-status"
            onChange={(e) => onChange("website", e.target.value)}
            className={inputClass}
          />
        </Field>
        {duplicate ? (
          <button
            type="button"
            onClick={() => onOpenExisting(duplicate.id)}
            className="-mt-1.5 text-[11.5px] text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
          >
            Open {duplicate.name} instead
          </button>
        ) : (
          <LookupStatus lookup={lookup} color={STATUS_META[draft.status].color} />
        )}
        <Field label="Company name" htmlFor="add-name" error={errors.name} required>
          <Input
            id="add-name"
            value={draft.name}
            placeholder="Acme Inc."
            aria-invalid={Boolean(errors.name)}
            onChange={(e) => {
              nameTouched.current = e.target.value.trim().length > 0;
              onChange("name", e.target.value);
            }}
            className={inputClass}
          />
        </Field>
        <div className="space-y-1.5">
          <span className="text-[11.5px] text-zinc-500">Status</span>
          <StatusPicker value={draft.status} onChange={(s) => onChange("status", s)} />
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex items-center gap-1 pt-1 text-[12px] text-zinc-500 hover:text-zinc-300"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", expanded && "rotate-180")} />
          {expanded ? "Fewer details" : "More details"}
        </button>

        {expanded && (
          <CompanyFields
            idPrefix="add"
            value={draft}
            errors={errors}
            onChange={onChange}
            suggestions={suggestions}
            omitCore
          />
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-white/6 px-4 py-3">
        <Button type="submit" size="sm" disabled={submitting} className="flex-1">
          {submitting ? <Loader2 className="animate-spin" /> : <Plus />}
          Add company
        </Button>
        <span className="text-[11px] text-zinc-600">↵ Enter</span>
      </div>
    </form>
  );
}

function LookupStatus({ lookup, color }: { lookup: LookupState; color: string }) {
  let content: React.ReactNode = null;
  if (lookup.state === "loading") {
    content = (
      <>
        <Loader2 className="size-3 shrink-0 animate-spin" />
        <span className="truncate">Looking up {lookup.domain}…</span>
      </>
    );
  } else if (lookup.state === "done") {
    content = lookup.filled.length ? (
      <>
        {lookup.logoUrl ? <CompanyLogo url={lookup.logoUrl} color={color} size={14} /> : <Sparkles className="size-3 shrink-0 text-violet-300" />}
        <span className="truncate text-zinc-400">Filled {describeFields(lookup.filled)}</span>
      </>
    ) : (
      <>
        <Sparkles className="size-3 shrink-0" />
        <span className="truncate">Nothing new found on {lookup.domain}</span>
      </>
    );
  } else if (lookup.state === "failed") {
    content = <span className="truncate">Couldn&apos;t auto-fill: {lookup.error.charAt(0).toLowerCase() + lookup.error.slice(1)}</span>;
  }
  return (
    <div id="add-lookup-status" aria-live="polite" className={cn("-mt-1.5 flex min-h-4 items-center gap-1.5 text-[11.5px] text-zinc-500", !content && "hidden")}>
      {content}
    </div>
  );
}
