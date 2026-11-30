"use client";

import { memo, type ReactNode } from "react";
import { COMPANY_SIZES, type CompanyInput, type EditableField } from "@/types/company";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TagInput } from "@/components/sidebar/tag-input";
import { cn } from "@/lib/utils";

export type FieldErrors = Partial<Record<EditableField, string>>;

export interface FieldSuggestions {
  industries: string[];
  locations: string[];
  tags: string[];
}

interface CompanyFieldsProps {
  value: CompanyInput;
  errors: FieldErrors;
  onChange: <K extends EditableField>(field: K, value: CompanyInput[K]) => void;
  suggestions: FieldSuggestions;
  /** Hide name/website (rendered separately by quick-add). */
  omitCore?: boolean;
  idPrefix: string;
}

const SIZE_ITEMS = [{ value: "", label: "Unknown" }, ...COMPANY_SIZES.map((s) => ({ value: s, label: `${s} employees` }))];

export const inputClass =
  "h-8 border-white/8 bg-white/3 text-[13px] text-zinc-200 placeholder:text-zinc-600 focus-visible:border-white/20 focus-visible:ring-0 dark:bg-white/3 md:text-[13px]";

export function Field({
  label,
  htmlFor,
  error,
  children,
  className,
  required,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-[11.5px] font-normal text-zinc-500">
        {label}
        {required && <span className="text-zinc-600">*</span>}
      </Label>
      {children}
      {error && <p className="text-[11.5px] text-red-400">{error}</p>}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-[10.5px] font-medium tracking-wider text-zinc-600 uppercase">{children}</h3>;
}

function CompanyFieldsImpl({ value, errors, onChange, suggestions, omitCore, idPrefix }: CompanyFieldsProps) {
  const id = (f: string) => `${idPrefix}-${f}`;
  const text = (field: EditableField, placeholder: string, type = "text") => (
    <Input
      id={id(field)}
      type={type}
      value={value[field] as string}
      placeholder={placeholder}
      aria-invalid={Boolean(errors[field])}
      onChange={(e) => onChange(field, e.target.value as CompanyInput[typeof field])}
      className={inputClass}
    />
  );
  const date = (field: "dateAdded" | "lastVisited" | "applicationDate" | "followUpDate") => (
    <Input
      id={id(field)}
      type="date"
      value={value[field]}
      onChange={(e) => onChange(field, e.target.value)}
      className={cn(inputClass, "[color-scheme:dark]")}
    />
  );

  return (
    <div className="space-y-3">
      {!omitCore && (
        <>
          <Field label="Company name" htmlFor={id("name")} error={errors.name} required>
            {text("name", "Acme Inc.")}
          </Field>
          <Field label="Website" htmlFor={id("website")} error={errors.website} required>
            {text("website", "acme.com", "url")}
          </Field>
        </>
      )}

      <SectionTitle>Links</SectionTitle>
      <Field label="Careers page" htmlFor={id("careersUrl")} error={errors.careersUrl}>
        {text("careersUrl", "acme.com/careers", "url")}
      </Field>
      <Field label="LinkedIn" htmlFor={id("linkedinUrl")} error={errors.linkedinUrl}>
        {text("linkedinUrl", "linkedin.com/company/acme", "url")}
      </Field>

      <SectionTitle>Profile</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Industry" htmlFor={id("industry")}>
          <Input
            id={id("industry")}
            list={id("industry-list")}
            value={value.industry}
            placeholder="Fintech"
            onChange={(e) => onChange("industry", e.target.value)}
            className={inputClass}
          />
          <datalist id={id("industry-list")}>
            {suggestions.industries.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field label="Location" htmlFor={id("location")}>
          <Input
            id={id("location")}
            list={id("location-list")}
            value={value.location}
            placeholder="Berlin, Germany"
            onChange={(e) => onChange("location", e.target.value)}
            className={inputClass}
          />
          <datalist id={id("location-list")}>
            {suggestions.locations.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label="Company size" htmlFor={id("size")}>
        <Select
          value={value.size}
          items={SIZE_ITEMS}
          onValueChange={(v) => onChange("size", (v ?? "") as CompanyInput["size"])}
        >
          <SelectTrigger id={id("size")} className={cn(inputClass, "w-full")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SIZE_ITEMS.map((s) => (
              <SelectItem key={s.value || "unknown"} value={s.value} className="text-[13px]">
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Tags" htmlFor={id("tags")}>
        <TagInput id={id("tags")} value={value.tags} onChange={(t) => onChange("tags", t)} suggestions={suggestions.tags} />
      </Field>

      <SectionTitle>Contact</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Founder / recruiter" htmlFor={id("contactName")}>
          {text("contactName", "Jane Doe")}
        </Field>
        <Field label="Email" htmlFor={id("contactEmail")} error={errors.contactEmail}>
          {text("contactEmail", "jane@acme.com", "email")}
        </Field>
      </div>

      <SectionTitle>Timeline</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Date added" htmlFor={id("dateAdded")}>
          {date("dateAdded")}
        </Field>
        <Field label="Last visited" htmlFor={id("lastVisited")}>
          {date("lastVisited")}
        </Field>
        <Field label="Applied on" htmlFor={id("applicationDate")}>
          {date("applicationDate")}
        </Field>
        <Field label="Follow up" htmlFor={id("followUpDate")}>
          {date("followUpDate")}
        </Field>
      </div>

      <SectionTitle>Notes</SectionTitle>
      <Textarea
        id={id("notes")}
        aria-label="Personal notes"
        value={value.notes}
        placeholder="Why this company? People you met, role ideas, next steps…"
        onChange={(e) => onChange("notes", e.target.value)}
        className="min-h-28 resize-y border-white/8 bg-white/3 text-[13px] leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus-visible:border-white/20 focus-visible:ring-0 dark:bg-white/3 md:text-[13px]"
      />
    </div>
  );
}

export const CompanyFields = memo(CompanyFieldsImpl) as typeof CompanyFieldsImpl;
