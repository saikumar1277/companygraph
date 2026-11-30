import type { CompanySize } from "@/types/company";

/** Details read from a company's public homepage. Every field is optional. */
export interface EnrichedDetails {
  name?: string;
  description?: string;
  careersUrl?: string;
  linkedinUrl?: string;
  location?: string;
  industry?: string;
  size?: CompanySize;
  logoUrl?: string;
}

export type EnrichResponse =
  | { ok: true; details: EnrichedDetails; cached: boolean }
  | { ok: false; error: string };
