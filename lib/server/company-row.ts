import type { Company, CompanyInput } from "@/types/company";

/** Database row shape of public.companies. */
export interface CompanyRow {
  id: string;
  user_id: string;
  name: string;
  website: string;
  domain: string;
  careers_url: string;
  linkedin_url: string;
  location: string;
  industry: string;
  size: string;
  contact_name: string;
  contact_email: string;
  status: string;
  notes: string;
  tags: string[];
  date_added: string;
  last_visited: string;
  application_date: string;
  follow_up_date: string;
  logo_url: string;
  sample: boolean;
  updated_at: string;
  deleted_at: string | null;
}

const FIELD_TO_COLUMN = {
  name: "name",
  website: "website",
  domain: "domain",
  careersUrl: "careers_url",
  linkedinUrl: "linkedin_url",
  location: "location",
  industry: "industry",
  size: "size",
  contactName: "contact_name",
  contactEmail: "contact_email",
  status: "status",
  notes: "notes",
  tags: "tags",
  dateAdded: "date_added",
  lastVisited: "last_visited",
  applicationDate: "application_date",
  followUpDate: "follow_up_date",
  logoUrl: "logo_url",
} as const satisfies Record<keyof CompanyInput | "domain", keyof CompanyRow>;

export function rowToCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    name: row.name,
    website: row.website,
    domain: row.domain,
    careersUrl: row.careers_url,
    linkedinUrl: row.linkedin_url,
    location: row.location,
    industry: row.industry,
    size: row.size as Company["size"],
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    status: row.status as Company["status"],
    notes: row.notes,
    tags: row.tags ?? [],
    dateAdded: row.date_added,
    lastVisited: row.last_visited,
    applicationDate: row.application_date,
    followUpDate: row.follow_up_date,
    logoUrl: row.logo_url,
    updatedAt: Date.parse(row.updated_at),
    sample: row.sample ? 1 : 0,
  };
}

/** Column values for an insert (everything except bookkeeping columns). */
export function companyToRow(c: Company, userId: string): Omit<CompanyRow, "updated_at" | "deleted_at"> {
  return {
    id: c.id,
    user_id: userId,
    name: c.name,
    website: c.website,
    domain: c.domain,
    careers_url: c.careersUrl,
    linkedin_url: c.linkedinUrl,
    location: c.location,
    industry: c.industry,
    size: c.size,
    contact_name: c.contactName,
    contact_email: c.contactEmail,
    status: c.status,
    notes: c.notes,
    tags: c.tags,
    date_added: c.dateAdded,
    last_visited: c.lastVisited,
    application_date: c.applicationDate,
    follow_up_date: c.followUpDate,
    logo_url: c.logoUrl,
    sample: c.sample === 1,
  };
}

/** Column values for a partial update. */
export function patchToColumns(patch: Partial<Record<keyof typeof FIELD_TO_COLUMN, unknown>>): Partial<CompanyRow> {
  const out: Record<string, unknown> = {};
  for (const [field, column] of Object.entries(FIELD_TO_COLUMN)) {
    const value = patch[field as keyof typeof FIELD_TO_COLUMN];
    if (value !== undefined) out[column] = value;
  }
  return out as Partial<CompanyRow>;
}

/** Postgres unique-violation code (duplicate domain). */
export const UNIQUE_VIOLATION = "23505";
