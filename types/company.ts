export const COMPANY_STATUSES = [
  "visited",
  "researched",
  "interested",
  "contacted",
  "applied",
  "interviewing",
  "offer",
  "rejected",
] as const;

export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export const COMPANY_SIZES = [
  "1-10",
  "11-50",
  "51-200",
  "201-500",
  "501-1000",
  "1001-5000",
  "5000+",
] as const;

export type CompanySize = (typeof COMPANY_SIZES)[number];

/** Dates are stored as ISO calendar dates (YYYY-MM-DD) or "" when unset. */
export type IsoDate = string;

export interface Company {
  id: string;
  name: string;
  website: string;
  /** Normalized domain used for duplicate detection (unique index). */
  domain: string;
  careersUrl: string;
  linkedinUrl: string;
  location: string;
  industry: string;
  size: CompanySize | "";
  contactName: string;
  contactEmail: string;
  status: CompanyStatus;
  notes: string;
  tags: string[];
  dateAdded: IsoDate;
  lastVisited: IsoDate;
  applicationDate: IsoDate;
  followUpDate: IsoDate;
  /** Small square logo/icon URL (http/https), or "" when unknown. */
  logoUrl: string;
  /** Epoch ms of last modification. */
  updatedAt: number;
  /** 1 when the record belongs to the removable sample dataset. */
  sample: 0 | 1;
}

/** Fields a user can edit directly. */
export type CompanyInput = Omit<Company, "id" | "domain" | "updatedAt" | "sample">;

export type EditableField = keyof CompanyInput;

export type QuickFilter =
  | "researched"
  | "applied"
  | "contacted"
  | "interviewing"
  | "followups";

export type GroupBy = "industry" | "location" | "status" | "tags" | "none";

export interface Filters {
  statuses: CompanyStatus[];
  industries: string[];
  tags: string[];
  quick: QuickFilter | null;
}

export const EMPTY_FILTERS: Filters = {
  statuses: [],
  industries: [],
  tags: [],
  quick: null,
};
