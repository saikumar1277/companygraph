"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  COMPANY_STATUSES,
  EMPTY_FILTERS,
  type Company,
  type CompanyStatus,
  type Filters,
  type GroupBy,
  type QuickFilter,
} from "@/types/company";
import { useCompanies } from "@/hooks/use-companies";
import { useGraphModel } from "@/hooks/use-graph-model";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { countValues, matchesFilters, QUICK_FILTER_PREDICATES } from "@/lib/company";
import { buildSearchIndex, searchIndex } from "@/lib/search";
import {
  bulkInsert,
  clearAll,
  deleteCompany,
  DuplicateCompanyError,
  fillMissingFields,
  readLegacyCompanies,
  removeSampleData,
  restoreCompany,
  type BulkInsertResult,
} from "@/lib/db";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-context";
import { UserMenu } from "@/components/topbar/user-menu";
import { fetchCompanyDetails, type LookupResult } from "@/lib/enrich/client";
import { describeFields } from "@/lib/enrich/merge";
import { looksLikeWebsite, normalizeDomain, splitCareersLink } from "@/lib/url";
import { downloadFile, ImportError, parseImportFile, toCsv, toJson } from "@/lib/import-export";
import { getSampleCompanies, getStressCompanies } from "@/lib/sample-data";
import { isOverdue, todayIso } from "@/lib/dates";
import type { GraphController } from "@/components/graph/network-graph";
import { GraphStage } from "@/components/graph/graph-stage";
import type { Stats } from "@/components/graph/stats-bar";
import { TopBar } from "@/components/topbar/top-bar";
import { SearchBox } from "@/components/topbar/search-box";
import { FilterMenu } from "@/components/topbar/filter-menu";
import { DataMenu } from "@/components/topbar/data-menu";
import { CompanySidebar, type SidebarMode } from "@/components/sidebar/company-sidebar";
import { ConfirmDialog, type ConfirmRequest } from "@/components/sidebar/confirm-dialog";
import type { FieldSuggestions } from "@/components/sidebar/company-fields";
import type { AddPrefill } from "@/components/sidebar/add-company-form";

const NO_COMPANIES: Company[] = [];
const GROUP_BY_VALUES: readonly GroupBy[] = ["industry", "location", "status", "tags", "none"];

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable));
}

/** Blank fields a homepage lookup could plausibly fill. */
function needsDetails(c: Company): boolean {
  return !c.notes.trim() || !c.careersUrl || !c.linkedinUrl || !c.logoUrl || !c.industry;
}

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Run `task` over `items` with at most `limit` in flight. */
async function runPool<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      await task(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

function describeImport(r: BulkInsertResult): string {
  const parts = [`${r.added} added`];
  if (r.duplicates) parts.push(`${r.duplicates} duplicate${r.duplicates === 1 ? "" : "s"} skipped`);
  if (r.invalid) parts.push(`${r.invalid} invalid`);
  return parts.join(" · ");
}

const LEGACY_DONE_KEY = "cg:legacy-import-done";

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError || err instanceof ImportError ? err.message : fallback;
}

export function CompanyGraphApp() {
  const { user } = useAuth();
  const live = useCompanies(user.id);
  const loading = live === undefined;
  const companies = live ?? NO_COMPANIES;

  // ---- UI state ----------------------------------------------------------
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [groupBy, setGroupBy] = usePersistentState<GroupBy>("cg:groupBy", "industry", (v) =>
    GROUP_BY_VALUES.includes(v as GroupBy),
  );
  const [sidebarOpen, setSidebarOpen] = usePersistentState<boolean>("cg:sidebarOpen", true, (v) => typeof v === "boolean");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<SidebarMode>("overview");
  const [addFocusNonce, setAddFocusNonce] = useState(0);
  const [addPrefill, setAddPrefill] = useState<AddPrefill | null>(null);
  const bulkRun = useRef<{ cancelled: boolean } | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);
  // Companies already looked up this session; bulk fill won't retry them.
  const attempted = useRef(new Set<string>());
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const controller = useRef<GraphController | null>(null);

  // ---- Derived data ------------------------------------------------------
  const visible = useMemo(() => companies.filter((c) => matchesFilters(c, filters)), [companies, filters]);
  const model = useGraphModel(visible);
  const index = useMemo(() => buildSearchIndex(visible), [visible]);
  const search = useMemo(() => searchIndex(index, deferredQuery), [index, deferredQuery]);
  const matchIds = search?.ids ?? null;

  const selected = useMemo(
    () => (selectedId ? companies.find((c) => c.id === selectedId) ?? null : null),
    [companies, selectedId],
  );

  const stats: Stats = useMemo(() => {
    const followups = companies.filter(QUICK_FILTER_PREDICATES.followups);
    return {
      total: companies.length,
      researched: companies.filter(QUICK_FILTER_PREDICATES.researched).length,
      applied: companies.filter(QUICK_FILTER_PREDICATES.applied).length,
      contacted: companies.filter(QUICK_FILTER_PREDICATES.contacted).length,
      interviewing: companies.filter(QUICK_FILTER_PREDICATES.interviewing).length,
      followups: followups.length,
      overdue: followups.filter((c) => isOverdue(c.followUpDate)).length,
    };
  }, [companies]);

  const statusCounts = useMemo(() => {
    const counts = Object.fromEntries(COMPANY_STATUSES.map((s) => [s, 0])) as Record<CompanyStatus, number>;
    for (const c of companies) counts[c.status] += 1;
    return counts;
  }, [companies]);

  const industries = useMemo(() => countValues(companies, (c) => c.industry), [companies]);
  const tags = useMemo(() => countValues(companies, (c) => c.tags), [companies]);
  const locations = useMemo(() => countValues(companies, (c) => c.location), [companies]);
  const suggestions: FieldSuggestions = useMemo(
    () => ({
      industries: industries.map(([v]) => v),
      locations: locations.map(([v]) => v),
      tags: tags.map(([v]) => v),
    }),
    [industries, locations, tags],
  );
  const sampleCount = useMemo(() => companies.reduce((n, c) => n + c.sample, 0), [companies]);
  const fillable = useMemo(() => companies.filter((c) => !c.sample && needsDetails(c)), [companies]);

  // Selected company was deleted elsewhere → fall back to the overview.
  // Only once it has actually been seen: a just-added company is selected before
  // the live query has delivered it, and must not be treated as deleted.
  const seenSelected = useRef<string | null>(null);
  useEffect(() => {
    if (selected) {
      seenSelected.current = selected.id;
    } else if (!loading && selectedId && seenSelected.current === selectedId) {
      seenSelected.current = null;
      setSelectedId(null);
      setMode((m) => (m === "edit" ? "overview" : m));
    }
  }, [loading, selectedId, selected]);

  // ---- Actions -----------------------------------------------------------
  const selectCompany = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      setMode(id ? "edit" : "overview");
      if (id) setSidebarOpen(true);
    },
    [setSidebarOpen],
  );

  const focusCompany = useCallback((id: string) => controller.current?.focus(id), []);

  const pickFromSearch = useCallback(
    (company: Company) => {
      selectCompany(company.id);
      focusCompany(company.id);
    },
    [selectCompany, focusCompany],
  );

  const openAdd = useCallback(() => {
    setAddPrefill(null);
    setSelectedId(null);
    setMode("add");
    setSidebarOpen(true);
    setAddFocusNonce((n) => n + 1);
  }, [setSidebarOpen]);

  const onCreated = useCallback(
    (company: Company, pendingLookup: Promise<LookupResult> | null) => {
      const title = `${company.name} added`;
      const toastId = toast.success(title, pendingLookup ? { description: "Looking up details…" } : undefined);
      setQuery(""); // make sure the new node isn't dimmed by an old search
      selectCompany(company.id);
      // Let the simulation place the node before flying to it.
      setTimeout(() => focusCompany(company.id), 350);

      if (!pendingLookup) return;
      attempted.current.add(company.id);
      // The form was submitted before the lookup finished: apply it to the saved record.
      void pendingLookup
        .then(async (result) => {
          if (!result.ok) {
            if (!result.aborted) toast.success(title, { id: toastId, description: `Couldn't auto-fill: ${lowerFirst(result.error)}` });
            return;
          }
          const fields = await fillMissingFields(company.id, result.details);
          toast.success(title, {
            id: toastId,
            description: fields.length ? `Filled ${describeFields(fields)}` : "No extra details found on the site",
          });
        })
        .catch((err) => console.error(err));
    },
    [selectCompany, focusCompany],
  );

  /** Add a company from a pasted link, or jump to it if it already exists. */
  const addFromLink = useCallback(
    (link: string) => {
      const domain = normalizeDomain(link);
      if (!domain) return;
      const existing = companies.find((c) => c.domain === domain);
      if (existing) {
        selectCompany(existing.id);
        focusCompany(existing.id);
        toast(`${existing.name} is already in your graph`);
        return;
      }
      // A pasted careers page: the homepage is the website, the link is the careers page.
      const careers = splitCareersLink(link);
      setAddPrefill(
        careers
          ? { website: careers.home, careersUrl: careers.careers, nonce: Date.now() }
          : { website: link, nonce: Date.now() },
      );
      setSelectedId(null);
      setMode("add");
      setSidebarOpen(true);
      setAddFocusNonce((n) => n + 1);
    },
    [companies, selectCompany, focusCompany, setSidebarOpen],
  );

  const fillAllMissing = useCallback(async () => {
    if (bulkRun.current) return;
    const targets = fillable.filter((c) => !attempted.current.has(c.id));
    if (!targets.length) {
      toast(fillable.length ? "Already looked up every company with blank fields" : "Every company already has its details", {
        description: fillable.length ? "Sites that were tried this session aren't retried." : undefined,
      });
      return;
    }
    const run = { cancelled: false };
    bulkRun.current = run;
    setBulkRunning(true);
    const total = targets.length;
    let done = 0;
    let fieldsFilled = 0;
    let companiesFilled = 0;
    let failed = 0;
    const cancelAction = { label: "Stop", onClick: () => (run.cancelled = true) };
    const toastId = toast.loading(`Filling details… 0 / ${total}`, { action: cancelAction, duration: Infinity });

    await runPool(targets, 3, async (c) => {
      if (run.cancelled) return;
      attempted.current.add(c.id);
      const result = await fetchCompanyDetails(c.website);
      if (result.ok) {
        try {
          const fields = await fillMissingFields(c.id, result.details);
          if (fields.length) {
            fieldsFilled += fields.length;
            companiesFilled += 1;
          }
        } catch (err) {
          console.error(err);
          failed += 1;
        }
      } else {
        failed += 1;
      }
      done += 1;
      if (!run.cancelled) toast.loading(`Filling details… ${done} / ${total}`, { id: toastId, action: cancelAction, duration: Infinity });
    });

    bulkRun.current = null;
    setBulkRunning(false);
    const summary = `Filled ${fieldsFilled} field${fieldsFilled === 1 ? "" : "s"} across ${companiesFilled} compan${companiesFilled === 1 ? "y" : "ies"}`;
    const extra = failed ? `${failed} site${failed === 1 ? "" : "s"} couldn't be read.` : undefined;
    toast.success(run.cancelled ? `Stopped after ${done} of ${total}. ${summary}` : summary, {
      id: toastId,
      description: extra,
      action: undefined,
      duration: 6000,
    });
  }, [fillable]);

  const requestDelete = useCallback((company: Company) => {
    setConfirm({
      title: `Delete ${company.name}?`,
      description: "This removes the company and its notes from your account.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        try {
          await deleteCompany(company.id);
          toast(`${company.name} deleted`, {
            action: {
              label: "Undo",
              onClick: () => {
                restoreCompany(company).catch((err) =>
                  toast.error("Could not restore company", {
                    description: err instanceof DuplicateCompanyError ? err.message : errorMessage(err, ""),
                  }),
                );
              },
            },
          });
        } catch (err) {
          console.error(err);
          toast.error("Could not delete company", { description: errorMessage(err, "") || undefined });
        }
      },
    });
  }, []);

  const toggleStatus = useCallback(
    (status: CompanyStatus) =>
      setFilters((f) => ({
        ...f,
        statuses: f.statuses.includes(status) ? f.statuses.filter((s) => s !== status) : [...f.statuses, status],
      })),
    [],
  );

  const setQuick = useCallback((quick: QuickFilter | null) => setFilters((f) => ({ ...f, quick })), []);
  const clearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    setQuery("");
  }, []);

  const runInsert = useCallback(async (label: string, task: () => Promise<BulkInsertResult>) => {
    const id = toast.loading(label);
    try {
      const result = await task();
      toast.success(describeImport(result), {
        id,
        description: result.errors.length ? result.errors.join("\n") : undefined,
      });
      setTimeout(() => controller.current?.reset(), 900);
    } catch (err) {
      console.error(err);
      toast.error(errorMessage(err, "Import failed"), { id });
    }
  }, []);

  const importFile = useCallback(
    (file: File) =>
      runInsert(`Importing ${file.name}…`, async () => {
        const rows = await parseImportFile(file);
        if (!rows.length) throw new ImportError("No rows found in file.");
        return bulkInsert(rows);
      }),
    [runInsert],
  );

  const loadSample = useCallback(() => runInsert("Loading sample data…", () => bulkInsert(getSampleCompanies(), 1)), [runInsert]);
  const loadStress = useCallback(
    () => runInsert("Generating 2,000 companies…", () => bulkInsert(getStressCompanies(2000), 1)),
    [runInsert],
  );

  // Companies saved in this browser before accounts existed: offer to move them in, once.
  useEffect(() => {
    const dismissKey = `${LEGACY_DONE_KEY}:${user.id}`;
    if (storageGet(LEGACY_DONE_KEY) || storageGet(dismissKey)) return;
    let cancelled = false;
    let toastId: string | number | undefined;
    void readLegacyCompanies().then((legacy) => {
      const mine = legacy.filter((c) => !c.sample);
      if (cancelled || !mine.length) return;
      const n = mine.length;
      toastId = toast(`Found ${n} ${n === 1 ? "company" : "companies"} saved in this browser`, {
        description: "They were saved before accounts existed. Import them into your account?",
        duration: Infinity,
        action: {
          label: "Import",
          onClick: () => {
            storageSet(LEGACY_DONE_KEY, "1");
            void runInsert(`Importing ${n} companies…`, () => bulkInsert(mine));
          },
        },
        cancel: { label: "Dismiss", onClick: () => storageSet(dismissKey, "1") },
      });
    });
    return () => {
      cancelled = true;
      if (toastId !== undefined) toast.dismiss(toastId);
    };
  }, [user.id, runInsert]);

  const removeSample = useCallback(() => {
    setConfirm({
      title: "Remove sample data?",
      description: `Deletes the ${sampleCount} sample companies. Companies you added or imported are kept.`,
      confirmLabel: "Remove sample data",
      onConfirm: async () => {
        try {
          const n = await removeSampleData();
          toast.success(`Removed ${n} sample companies`);
        } catch (err) {
          toast.error("Could not remove sample data", { description: errorMessage(err, "") || undefined });
        }
      },
    });
  }, [sampleCount]);

  const deleteAll = useCallback(() => {
    setConfirm({
      title: "Delete all companies?",
      description: `This deletes all ${companies.length} companies from your account, on every device. Export a backup first if you might need them.`,
      confirmLabel: "Delete everything",
      onConfirm: async () => {
        try {
          await clearAll();
          selectCompany(null);
          toast.success("All companies deleted");
        } catch (err) {
          toast.error("Could not delete companies", { description: errorMessage(err, "") || undefined });
        }
      },
    });
  }, [companies.length, selectCompany]);

  const exportData = useCallback(
    (format: "csv" | "json") => {
      const stamp = todayIso();
      try {
        if (format === "csv") downloadFile(toCsv(companies), `companygraph-${stamp}.csv`, "text/csv;charset=utf-8");
        else downloadFile(toJson(companies), `companygraph-${stamp}.json`, "application/json");
        toast.success(`Exported ${companies.length} companies as ${format.toUpperCase()}`);
      } catch (err) {
        console.error(err);
        toast.error("Export failed");
      }
    },
    [companies],
  );

  const toggleSidebar = useCallback(() => setSidebarOpen((o) => !o), [setSidebarOpen]);

  // ---- Keyboard shortcuts -----------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirm || e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = isTypingTarget(e.target);
      if (e.key === "Escape") {
        if (typing) (e.target as HTMLElement).blur();
        else if (mode !== "overview") selectCompany(null);
        else if (query) setQuery("");
        return;
      }
      if (typing) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        openAdd();
      } else if (e.key === "]") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirm, mode, query, openAdd, selectCompany, toggleSidebar]);

  // Paste a link anywhere outside a text field to add that company.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (confirm || isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return;
      const text = e.clipboardData?.getData("text/plain").trim() ?? "";
      if (!looksLikeWebsite(text)) return;
      e.preventDefault();
      addFromLink(text);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [confirm, addFromLink]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#151619] text-zinc-200">
      <TopBar
        search={
          <SearchBox
            query={query}
            onQueryChange={setQuery}
            results={search?.top ?? []}
            matchCount={search?.ids.size ?? 0}
            onPick={pickFromSearch}
          />
        }
        filters={
          <FilterMenu
            filters={filters}
            statusCounts={statusCounts}
            industries={industries}
            tags={tags}
            onChange={setFilters}
          />
        }
        data={
          <DataMenu
            hasData={companies.length > 0}
            sampleCount={sampleCount}
            onImportFile={importFile}
            onExport={exportData}
            onLoadSample={loadSample}
            onLoadStress={loadStress}
            onRemoveSample={removeSample}
            onClearAll={deleteAll}
            fillableCount={fillable.length}
            fillRunning={bulkRunning}
            onFillMissing={fillAllMissing}
          />
        }
        account={<UserMenu />}
        visibleCount={visible.length}
        totalCount={companies.length}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        onAdd={openAdd}
      />

      <div className="relative flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1">
          {loading ? (
            <div className="flex h-full items-center justify-center text-[12.5px] text-zinc-600">Loading your graph…</div>
          ) : (
            <GraphStage
              model={model}
              groupBy={groupBy}
              onGroupByChange={setGroupBy}
              matchIds={matchIds}
              selectedId={selectedId}
              onSelect={selectCompany}
              controller={controller}
              stats={stats}
              statusCounts={statusCounts}
              activeStatuses={filters.statuses}
              onToggleStatus={toggleStatus}
              quickFilter={filters.quick}
              onQuickFilter={setQuick}
              totalCount={companies.length}
              onAddCompany={openAdd}
              onLoadSample={loadSample}
              onClearFilters={clearFilters}
            />
          )}
        </main>

        <CompanySidebar
          open={sidebarOpen}
          mode={mode}
          selected={selected}
          companies={companies}
          suggestions={suggestions}
          addFocusNonce={addFocusNonce}
          addPrefill={addPrefill}
          onSelect={selectCompany}
          onAdd={openAdd}
          onCreated={onCreated}
          onCloseAdd={() => setMode(selectedId ? "edit" : "overview")}
          onDelete={requestDelete}
          onFocus={focusCompany}
        />
      </div>

      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
