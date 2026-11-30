"use client";

import type { Company } from "@/types/company";
import type { FieldSuggestions } from "@/components/sidebar/company-fields";
import type { LookupResult } from "@/lib/enrich/client";
import { AddCompanyForm, type AddPrefill } from "@/components/sidebar/add-company-form";
import { CompanyEditor } from "@/components/sidebar/company-editor";
import { OverviewPanel } from "@/components/sidebar/overview-panel";
import { cn } from "@/lib/utils";

export type SidebarMode = "overview" | "add" | "edit";

interface CompanySidebarProps {
  open: boolean;
  mode: SidebarMode;
  selected: Company | null;
  companies: Company[];
  suggestions: FieldSuggestions;
  addFocusNonce: number;
  addPrefill: AddPrefill | null;
  onSelect: (id: string | null) => void;
  onAdd: () => void;
  onCreated: (company: Company, pendingLookup: Promise<LookupResult> | null) => void;
  onCloseAdd: () => void;
  onDelete: (company: Company) => void;
  onFocus: (id: string) => void;
}

export function CompanySidebar(props: CompanySidebarProps) {
  const { open, mode, selected } = props;

  return (
    <aside
      aria-label="Company details"
      aria-hidden={!open}
      inert={!open}
      className={cn(
        // Overlay drawer on small screens, docked panel from md up.
        "absolute inset-y-0 right-0 z-20 shrink-0 overflow-hidden border-l border-white/6 bg-[#17181b] shadow-2xl shadow-black/50 transition-[width,opacity] duration-300 ease-out md:relative md:shadow-none",
        open ? "w-[min(380px,100vw)] opacity-100" : "w-0 border-l-0 opacity-0",
      )}
    >
      <div className="h-full w-[min(380px,100vw)]">
        {mode === "add" ? (
          <AddCompanyForm
            suggestions={props.suggestions}
            onCreated={props.onCreated}
            onOpenExisting={(id) => props.onSelect(id)}
            onCancel={props.onCloseAdd}
            focusNonce={props.addFocusNonce}
            prefill={props.addPrefill}
          />
        ) : mode === "edit" && selected ? (
          <CompanyEditor
            key={selected.id}
            company={selected}
            suggestions={props.suggestions}
            onClose={() => props.onSelect(null)}
            onDelete={props.onDelete}
            onFocus={props.onFocus}
          />
        ) : (
          <OverviewPanel companies={props.companies} onSelect={(id) => props.onSelect(id)} onAdd={props.onAdd} />
        )}
      </div>
    </aside>
  );
}
