import type { CompanyStatus, GroupBy, QuickFilter } from "@/types/company";

export interface StatusMeta {
  label: string;
  color: string;
}

export const STATUS_META: Record<CompanyStatus, StatusMeta> = {
  visited: { label: "Visited", color: "#8b9099" },
  researched: { label: "Researched", color: "#4f8cff" },
  interested: { label: "Interested", color: "#a37bff" },
  contacted: { label: "Contacted", color: "#2fd0e6" },
  applied: { label: "Applied", color: "#ff9a4d" },
  interviewing: { label: "Interviewing", color: "#f5cf3a" },
  offer: { label: "Offer received", color: "#3fd68f" },
  rejected: { label: "Rejected", color: "#f26d6d" },
};

export const QUICK_FILTER_LABELS: Record<QuickFilter, string> = {
  researched: "Researched",
  applied: "Applications",
  contacted: "Contacted",
  interviewing: "Interviews",
  followups: "Follow-ups",
};

export const GROUP_BY_LABELS: Record<GroupBy, string> = {
  industry: "Industry",
  location: "Location",
  status: "Status",
  tags: "Tags",
  none: "No grouping",
};

export const GRAPH_COLORS = {
  background: "#151619",
  link: "rgba(170, 178, 196, 0.13)",
  linkCross: "rgba(170, 178, 196, 0.045)",
  linkDim: "rgba(170, 178, 196, 0.03)",
  linkHighlight: "rgba(200, 210, 230, 0.55)",
  label: "rgba(220, 224, 232, 0.82)",
  labelDim: "rgba(220, 224, 232, 0.12)",
  cluster: "rgba(200, 206, 220, 0.16)",
} as const;
