import type { CompanyInput } from "@/types/company";
import type { FieldErrors } from "@/components/sidebar/company-fields";
import { isValidOptionalEmail, isValidOptionalUrl, normalizeDomain } from "@/lib/url";
import { todayIso } from "@/lib/dates";

export function emptyInput(): CompanyInput {
  return {
    name: "",
    website: "",
    careersUrl: "",
    linkedinUrl: "",
    location: "",
    industry: "",
    size: "",
    contactName: "",
    contactEmail: "",
    status: "visited",
    notes: "",
    tags: [],
    dateAdded: todayIso(),
    lastVisited: todayIso(),
    applicationDate: "",
    followUpDate: "",
    logoUrl: "",
  };
}

export function validateInput(input: CompanyInput): FieldErrors {
  const errors: FieldErrors = {};
  if (!input.name.trim()) errors.name = "Company name is required";
  if (!input.website.trim()) errors.website = "Website is required";
  else if (!normalizeDomain(input.website)) errors.website = "Enter a valid website, e.g. acme.com";
  if (!isValidOptionalUrl(input.careersUrl)) errors.careersUrl = "Enter a valid URL";
  if (!isValidOptionalUrl(input.linkedinUrl)) errors.linkedinUrl = "Enter a valid URL";
  if (!isValidOptionalEmail(input.contactEmail)) errors.contactEmail = "Enter a valid email";
  return errors;
}

/** "stripe.com" -> "Stripe", "getdbt.com" -> "Getdbt" — a starting point, not a guess at branding. */
export function nameFromDomain(domain: string): string {
  const root = domain.split(".")[0] ?? "";
  return root ? root.charAt(0).toUpperCase() + root.slice(1) : "";
}
