import { COMPANY_SIZES, COMPANY_STATUSES, type CompanyInput, type CompanyStatus } from "@/types/company";
import { shiftDays, todayIso } from "@/lib/dates";

type Seed = [
  name: string,
  website: string,
  industry: string,
  location: string,
  status: CompanyStatus,
  tags: string,
];

const SEEDS: Seed[] = [
  ["Stripe", "stripe.com", "Fintech", "San Francisco, CA", "applied", "payments; api; remote-friendly"],
  ["Plaid", "plaid.com", "Fintech", "San Francisco, CA", "researched", "api; banking"],
  ["Ramp", "ramp.com", "Fintech", "New York, NY", "interested", "payments; startup"],
  ["Brex", "brex.com", "Fintech", "San Francisco, CA", "visited", "payments"],
  ["Mercury", "mercury.com", "Fintech", "San Francisco, CA", "contacted", "banking; startup"],
  ["Wise", "wise.com", "Fintech", "London, UK", "researched", "payments; international"],
  ["Monzo", "monzo.com", "Fintech", "London, UK", "rejected", "banking"],
  ["Revolut", "revolut.com", "Fintech", "London, UK", "visited", "banking; international"],
  ["Vercel", "vercel.com", "Developer Tools", "San Francisco, CA", "interviewing", "frontend; nextjs; remote-friendly"],
  ["Linear", "linear.app", "Developer Tools", "San Francisco, CA", "applied", "productivity; design; remote-friendly"],
  ["GitHub", "github.com", "Developer Tools", "San Francisco, CA", "researched", "open-source; devops"],
  ["GitLab", "gitlab.com", "Developer Tools", "Remote", "contacted", "devops; open-source; remote-friendly"],
  ["Netlify", "netlify.com", "Developer Tools", "Remote", "visited", "frontend; remote-friendly"],
  ["Supabase", "supabase.com", "Developer Tools", "Remote", "interested", "database; open-source; remote-friendly"],
  ["PlanetScale", "planetscale.com", "Developer Tools", "San Francisco, CA", "researched", "database"],
  ["Postman", "postman.com", "Developer Tools", "Bangalore, India", "applied", "api"],
  ["Sentry", "sentry.io", "Developer Tools", "San Francisco, CA", "visited", "observability; open-source"],
  ["Datadog", "datadoghq.com", "Cloud Infrastructure", "New York, NY", "interviewing", "observability; devops"],
  ["Cloudflare", "cloudflare.com", "Cloud Infrastructure", "San Francisco, CA", "applied", "security; networking"],
  ["HashiCorp", "hashicorp.com", "Cloud Infrastructure", "San Francisco, CA", "researched", "devops; open-source"],
  ["DigitalOcean", "digitalocean.com", "Cloud Infrastructure", "New York, NY", "visited", "devops"],
  ["Fly.io", "fly.io", "Cloud Infrastructure", "Remote", "interested", "devops; remote-friendly; startup"],
  ["Snowflake", "snowflake.com", "Data & Analytics", "Bozeman, MT", "visited", "database; enterprise"],
  ["Databricks", "databricks.com", "Data & Analytics", "San Francisco, CA", "contacted", "ml; enterprise"],
  ["dbt Labs", "getdbt.com", "Data & Analytics", "Remote", "researched", "analytics; open-source; remote-friendly"],
  ["Amplitude", "amplitude.com", "Data & Analytics", "San Francisco, CA", "visited", "analytics; product"],
  ["Mixpanel", "mixpanel.com", "Data & Analytics", "San Francisco, CA", "rejected", "analytics; product"],
  ["Hugging Face", "huggingface.co", "AI / ML", "New York, NY", "interested", "ml; open-source"],
  ["Cohere", "cohere.com", "AI / ML", "Toronto, Canada", "researched", "ml; nlp"],
  ["Scale AI", "scale.com", "AI / ML", "San Francisco, CA", "applied", "ml; data"],
  ["Weights & Biases", "wandb.ai", "AI / ML", "San Francisco, CA", "visited", "ml; observability"],
  ["Runway", "runwayml.com", "AI / ML", "New York, NY", "contacted", "ml; design; creative"],
  ["Figma", "figma.com", "Design", "San Francisco, CA", "interviewing", "design; collaboration"],
  ["Canva", "canva.com", "Design", "Sydney, Australia", "applied", "design; creative"],
  ["Framer", "framer.com", "Design", "Amsterdam, Netherlands", "interested", "design; frontend"],
  ["Miro", "miro.com", "Productivity", "Amsterdam, Netherlands", "visited", "collaboration; remote-friendly"],
  ["Notion", "notion.so", "Productivity", "San Francisco, CA", "offer", "productivity; collaboration"],
  ["Airtable", "airtable.com", "Productivity", "San Francisco, CA", "researched", "productivity; no-code"],
  ["Asana", "asana.com", "Productivity", "San Francisco, CA", "visited", "productivity; enterprise"],
  ["Loom", "loom.com", "Productivity", "Remote", "contacted", "collaboration; video; remote-friendly"],
  ["Zapier", "zapier.com", "Productivity", "Remote", "applied", "no-code; automation; remote-friendly"],
  ["Shopify", "shopify.com", "E-commerce", "Ottawa, Canada", "interviewing", "payments; remote-friendly"],
  ["Klaviyo", "klaviyo.com", "E-commerce", "Boston, MA", "visited", "marketing"],
  ["Faire", "faire.com", "E-commerce", "San Francisco, CA", "researched", "marketplace"],
  ["Etsy", "etsy.com", "E-commerce", "New York, NY", "rejected", "marketplace; creative"],
  ["HubSpot", "hubspot.com", "Marketing", "Boston, MA", "applied", "marketing; enterprise"],
  ["Intercom", "intercom.com", "Customer Support", "Dublin, Ireland", "contacted", "support; ml"],
  ["Zendesk", "zendesk.com", "Customer Support", "San Francisco, CA", "visited", "support; enterprise"],
  ["Twilio", "twilio.com", "Communications", "San Francisco, CA", "researched", "api; messaging"],
  ["Discord", "discord.com", "Communications", "San Francisco, CA", "interested", "community; messaging"],
  ["Slack", "slack.com", "Communications", "San Francisco, CA", "visited", "messaging; collaboration"],
  ["Duolingo", "duolingo.com", "EdTech", "Pittsburgh, PA", "applied", "education; mobile"],
  ["Coursera", "coursera.org", "EdTech", "Mountain View, CA", "visited", "education"],
  ["Khan Academy", "khanacademy.org", "EdTech", "Remote", "interested", "education; nonprofit; remote-friendly"],
  ["Spotify", "spotify.com", "Media", "Stockholm, Sweden", "researched", "music; mobile"],
  ["Klarna", "klarna.com", "Fintech", "Stockholm, Sweden", "visited", "payments; international"],
  ["Razorpay", "razorpay.com", "Fintech", "Bangalore, India", "contacted", "payments; api"],
  ["Freshworks", "freshworks.com", "Customer Support", "Chennai, India", "researched", "support; enterprise"],
  ["Zoho", "zoho.com", "Productivity", "Chennai, India", "visited", "enterprise"],
  ["Atlassian", "atlassian.com", "Developer Tools", "Sydney, Australia", "applied", "collaboration; devops; remote-friendly"],
  ["1Password", "1password.com", "Security", "Toronto, Canada", "interested", "security; remote-friendly"],
  ["Okta", "okta.com", "Security", "San Francisco, CA", "visited", "security; enterprise"],
  ["Tailscale", "tailscale.com", "Security", "Toronto, Canada", "contacted", "networking; security; remote-friendly"],
  ["Ro", "ro.co", "HealthTech", "New York, NY", "visited", "health"],
  ["Oscar Health", "hioscar.com", "HealthTech", "New York, NY", "researched", "health; insurance"],
];

const NOTE_SNIPPETS = [
  "Strong engineering blog, great culture signals.",
  "Team is growing; posted several frontend roles.",
  "Met an engineer at a meetup — follow up on referral.",
  "Interesting product; check open roles monthly.",
  "Compensation looks competitive. Hybrid policy.",
  "Recruiter replied quickly, friendly process.",
  "Need to tailor resume toward infrastructure work.",
  "",
];

const CONTACTS = ["Alex Rivera", "Priya Shah", "Jordan Lee", "Sam Chen", "Taylor Morgan", "Chris Novak", ""];

/** Small deterministic PRNG so the sample set is stable across loads. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}

function datesFor(status: CompanyStatus, rand: () => number) {
  const today = todayIso();
  const added = shiftDays(today, -Math.floor(10 + rand() * 80));
  const visited = shiftDays(today, -Math.floor(rand() * 10));
  const appliedStatuses: CompanyStatus[] = ["applied", "interviewing", "offer", "rejected"];
  const applicationDate = appliedStatuses.includes(status) ? shiftDays(added, Math.floor(rand() * 8)) : "";
  const followUp =
    status === "applied" || status === "contacted" || status === "interviewing"
      ? shiftDays(today, Math.floor(rand() * 14) - 4)
      : "";
  return { dateAdded: added, lastVisited: visited, applicationDate, followUpDate: followUp };
}

export function getSampleCompanies(): Partial<CompanyInput>[] {
  const rand = mulberry32(42);
  return SEEDS.map(([name, website, industry, location, status, tags]) => {
    const slug = website.split(".")[0];
    return {
      name,
      website: `https://${website}`,
      careersUrl: `https://${website}/careers`,
      linkedinUrl: `https://www.linkedin.com/company/${slug}`,
      industry,
      location,
      status,
      tags: tags.split(";").map((t) => t.trim()),
      size: pick(rand, COMPANY_SIZES),
      contactName: pick(rand, CONTACTS),
      contactEmail: "",
      notes: pick(rand, NOTE_SNIPPETS),
      ...datesFor(status, rand),
    };
  });
}

const SYLLABLES = ["nova", "flux", "orbit", "quanta", "vertex", "lumen", "pixel", "atlas", "nimbus", "forge", "pulse", "echo", "cobalt", "ember", "zenith", "harbor", "drift", "spark", "aero", "terra"];
const SUFFIXES = ["labs", "ai", "hq", "works", "systems", "cloud", "io", "data", "soft", "ly"];
const INDUSTRIES = ["Fintech", "Developer Tools", "AI / ML", "HealthTech", "E-commerce", "Security", "Productivity", "Data & Analytics", "EdTech", "Climate", "Gaming", "Media"];
const CITIES = ["San Francisco, CA", "New York, NY", "London, UK", "Berlin, Germany", "Bangalore, India", "Toronto, Canada", "Austin, TX", "Remote", "Singapore", "Seattle, WA", "Paris, France", "Sydney, Australia"];
const TAGS = ["remote-friendly", "startup", "enterprise", "api", "ml", "open-source", "design", "mobile", "payments", "b2b", "b2c", "series-a", "series-b", "public", "frontend", "backend"];

/** Synthetic dataset for performance testing (marked as sample data). */
export function getStressCompanies(count: number): Partial<CompanyInput>[] {
  const rand = mulberry32(7);
  const out: Partial<CompanyInput>[] = [];
  for (let i = 0; i < count; i++) {
    const base = `${pick(rand, SYLLABLES)}${pick(rand, SUFFIXES)}`;
    const name = `${base.charAt(0).toUpperCase()}${base.slice(1)} ${i + 1}`;
    const status = pick(rand, COMPANY_STATUSES);
    const tagCount = 1 + Math.floor(rand() * 3);
    const tags = Array.from({ length: tagCount }, () => pick(rand, TAGS));
    out.push({
      name,
      website: `https://${base}${i + 1}.example.com`,
      industry: pick(rand, INDUSTRIES),
      location: pick(rand, CITIES),
      status,
      tags,
      size: pick(rand, COMPANY_SIZES),
      notes: pick(rand, NOTE_SNIPPETS),
      ...datesFor(status, rand),
    });
  }
  return out;
}
