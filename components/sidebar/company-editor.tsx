"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Eye, Loader2, Briefcase, Trash2, X, AlertCircle, Locate, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { Company, CompanyInput, EditableField } from "@/types/company";
import { DuplicateCompanyError, fillMissingFields, updateCompany, ValidationError } from "@/lib/db";
import { fetchCompanyDetails } from "@/lib/enrich/client";
import { describeFields } from "@/lib/enrich/merge";
import { CompanyLogo } from "@/components/company-logo";
import { STATUS_META } from "@/lib/constants";
import { validateInput } from "@/lib/validation";
import { formatDate, isOverdue, todayIso } from "@/lib/dates";
import { openExternal } from "@/lib/url";
import { CompanyFields, type FieldErrors, type FieldSuggestions } from "@/components/sidebar/company-fields";
import { StatusPicker } from "@/components/sidebar/status-picker";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface CompanyEditorProps {
  company: Company;
  suggestions: FieldSuggestions;
  onClose: () => void;
  onDelete: (company: Company) => void;
  onFocus: (id: string) => void;
}

type SaveState = "idle" | "pending" | "saving" | "saved" | "error" | "failed";

const AUTOSAVE_DELAY = 450;

function toInput(c: Company): CompanyInput {
  return {
    name: c.name,
    website: c.website,
    careersUrl: c.careersUrl,
    linkedinUrl: c.linkedinUrl,
    location: c.location,
    industry: c.industry,
    size: c.size,
    contactName: c.contactName,
    contactEmail: c.contactEmail,
    status: c.status,
    notes: c.notes,
    tags: c.tags,
    dateAdded: c.dateAdded,
    lastVisited: c.lastVisited,
    applicationDate: c.applicationDate,
    followUpDate: c.followUpDate,
    logoUrl: c.logoUrl ?? "",
  };
}

function sameValue(a: CompanyInput[EditableField], b: CompanyInput[EditableField]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => v === b[i]);
  return a === b;
}

/**
 * Full company view + editor. Every change is validated and autosaved after a
 * short debounce; invalid fields are held back (and flagged) instead of saved.
 */
export function CompanyEditor({ company, suggestions, onClose, onDelete, onFocus }: CompanyEditorProps) {
  const [draft, setDraft] = useState<CompanyInput>(() => toInput(company));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const draftRef = useRef(draft);
  const savedRef = useRef<CompanyInput>(toInput(company));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The parent keys this component by company id, so the id is fixed for its lifetime.
  const idRef = useRef(company.id);

  const flush = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const id = idRef.current;
    const current = draftRef.current;
    const saved = savedRef.current;
    const found = validateInput(current);

    const patch: Partial<CompanyInput> = {};
    (Object.keys(current) as EditableField[]).forEach((field) => {
      if (found[field]) return; // hold back invalid values
      if (!sameValue(current[field], saved[field])) {
        (patch as Record<EditableField, unknown>)[field] = current[field];
      }
    });

    const hasErrors = Object.values(found).some(Boolean);
    setErrors(found);
    if (!Object.keys(patch).length) {
      setSaveState((s) => (s === "idle" && !hasErrors ? "idle" : hasErrors ? "error" : "saved"));
      return;
    }

    setSaveState("saving");
    try {
      await updateCompany(id, patch);
      savedRef.current = { ...saved, ...patch };
      setSaveState(hasErrors ? "error" : "saved");
    } catch (err) {
      if (err instanceof DuplicateCompanyError) {
        setErrors((e) => ({ ...e, website: `${err.existing?.name ?? "Another company"} already uses ${err.domain}` }));
        // Save everything except the conflicting website.
        const { website: _omit, ...rest } = patch;
        void _omit;
        if (Object.keys(rest).length) {
          await updateCompany(id, rest).catch(() => undefined);
          savedRef.current = { ...saved, ...rest };
        }
      } else if (err instanceof ValidationError) {
        setErrors((e) => ({ ...e, website: err.message }));
      } else {
        // Network / server problem: unsaved values stay in the draft and are retried on the next edit.
        console.error(err);
        setSaveState("failed");
        return;
      }
      setSaveState("error");
    }
  }, []);

  // Pick up external changes (e.g. status toggled elsewhere) when no local edit is pending.
  useEffect(() => {
    if (idRef.current === company.id && !timerRef.current && saveState !== "saving") {
      const next = toInput(company);
      savedRef.current = next;
      const hasLocalErrors = Object.values(errors).some(Boolean);
      if (!hasLocalErrors) {
        draftRef.current = next;
        setDraft(next);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.updatedAt]);

  // Flush on unmount.
  useEffect(() => () => void flush(), [flush]);

  const onChange = useCallback(
    <K extends EditableField>(field: K, value: CompanyInput[K]) => {
      const next = { ...draftRef.current, [field]: value };
      draftRef.current = next;
      setDraft(next);
      setSaveState("pending");
      if (timerRef.current) clearTimeout(timerRef.current);
      // Status / tag / date changes are discrete actions: save immediately.
      const immediate = field === "status" || field === "tags" || field === "size";
      timerRef.current = setTimeout(() => void flush(), immediate ? 0 : AUTOSAVE_DELAY);
    },
    [flush],
  );

  const [filling, setFilling] = useState(false);
  const fillDetails = useCallback(async () => {
    if (filling) return;
    setFilling(true);
    try {
      await flush(); // save pending edits first so they count as "filled in"
      const result = await fetchCompanyDetails(company.website);
      if (!result.ok) {
        toast.error(`Couldn't read ${company.domain}`, { description: result.error });
        return;
      }
      const fields = await fillMissingFields(idRef.current, result.details);
      if (fields.length) toast.success(`Filled ${describeFields(fields)}`);
      else toast(`No new details for ${company.name}`, { description: "Only blank fields are filled, so nothing you entered was changed." });
    } catch (err) {
      console.error(err);
      toast.error("Couldn't save the details");
    } finally {
      setFilling(false);
    }
  }, [filling, flush, company.website, company.domain, company.name]);

  const meta = STATUS_META[draft.status];
  const followOverdue = draft.followUpDate && isOverdue(draft.followUpDate);

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="border-b border-white/6 px-4 pt-4 pb-3">
        <div className="flex items-start gap-2.5">
          <CompanyLogo url={draft.logoUrl} color={meta.color} size={30} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <h2 className={cn("truncate text-[15px] font-semibold text-zinc-100", errors.name && "text-red-300")}>
              {draft.name.trim() || company.name}
            </h2>
            <button
              type="button"
              onClick={() => openExternal(company.website)}
              className="flex max-w-full items-center gap-1 text-[12px] text-zinc-500 hover:text-zinc-300"
            >
              <span className="truncate">{company.domain}</span>
              <ExternalLink className="size-3 shrink-0" />
            </button>
          </div>
          <SaveIndicator state={saveState} />
          <IconButton label="Close" onClick={onClose}>
            <X />
          </IconButton>
        </div>

        <div className="mt-3 flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              openExternal(company.website);
              onChange("lastVisited", todayIso());
            }}
            className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md bg-zinc-100 text-[12px] font-medium text-zinc-900 transition-colors hover:bg-white"
          >
            <ExternalLink className="size-3.5" /> Open website
          </button>
          <IconButton label="Careers page" disabled={!draft.careersUrl} onClick={() => openExternal(draft.careersUrl)}>
            <Briefcase />
          </IconButton>
          <IconButton label="LinkedIn" disabled={!draft.linkedinUrl} onClick={() => openExternal(draft.linkedinUrl)}>
            <span className="text-[11px] leading-none font-bold tracking-tight">in</span>
          </IconButton>
          <IconButton label={filling ? "Looking up details…" : "Fill missing details from website"} onClick={fillDetails} disabled={filling}>
            {filling ? <Loader2 className="animate-spin" /> : <Sparkles />}
          </IconButton>
          <IconButton label="Mark visited today" onClick={() => onChange("lastVisited", todayIso())}>
            <Eye />
          </IconButton>
          <IconButton label="Focus in graph" onClick={() => onFocus(company.id)}>
            <Locate />
          </IconButton>
          <IconButton label="Delete company" onClick={() => onDelete(company)} destructive>
            <Trash2 />
          </IconButton>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-zinc-500">
          <span>Added {formatDate(draft.dateAdded)}</span>
          {draft.lastVisited && <span>Visited {formatDate(draft.lastVisited)}</span>}
          {draft.followUpDate && (
            <span className={cn(followOverdue && "text-red-400")}>
              Follow up {formatDate(draft.followUpDate)}
              {followOverdue && " · overdue"}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="space-y-1.5">
          <span className="text-[11.5px] text-zinc-500">Status</span>
          <StatusPicker value={draft.status} onChange={(s) => onChange("status", s)} />
        </div>
        <CompanyFields
          idPrefix={`edit-${company.id}`}
          value={draft}
          errors={errors}
          onChange={onChange}
          suggestions={suggestions}
        />
      </div>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "idle") return null;
  return (
    <span
      className={cn(
        "mt-1 flex shrink-0 items-center gap-1 text-[11px] transition-opacity",
        state === "error" || state === "failed" ? "text-red-400" : "text-zinc-500",
      )}
      aria-live="polite"
    >
      {state === "saving" || state === "pending" ? (
        <Loader2 className="size-3 animate-spin" />
      ) : state === "saved" ? (
        <Check className="size-3" />
      ) : (
        <AlertCircle className="size-3" />
      )}
      {state === "error" ? "Fix errors" : state === "failed" ? "Not saved" : state === "saved" ? "Saved" : "Saving"}
    </span>
  );
}

function IconButton({
  label,
  onClick,
  children,
  disabled,
  destructive,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-md border border-white/6 text-zinc-400 transition-colors hover:bg-white/6 hover:text-zinc-100 disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-3.5",
              destructive && "hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400",
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
