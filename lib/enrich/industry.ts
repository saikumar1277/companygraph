/**
 * A transparent keyword heuristic for guessing a company's industry from its
 * own homepage copy. It only answers when one industry clearly wins; otherwise
 * the field is left blank for the user to fill.
 */

const INDUSTRY_KEYWORDS: ReadonlyArray<readonly [industry: string, keywords: readonly string[]]> = [
  [
    "Fintech",
    [
      "fintech", "payment", "payments", "payouts", "banking", "bank account", "neobank", "financial",
      "finance", "invoicing", "invoices", "spend management", "corporate card", "credit card", "debit card",
      "lending", "loans", "mortgage", "treasury", "accounting", "bookkeeping", "expense management",
      "money transfer", "remittance", "crypto", "cryptocurrency", "stablecoin", "brokerage", "investing",
      "insurance", "wealth",
    ],
  ],
  [
    "Developer Tools",
    [
      "software engineering", "software development", "software lifecycle", "developer experience", "devsecops", "source code", "web apps", "frontend cloud", "code review",
      "developer", "developers", "developer platform", "api", "apis", "sdk", "open source", "open-source",
      "code", "coding", "codebase", "git", "repository", "pull request", "ci/cd", "continuous integration",
      "debugging", "error tracking", "frontend", "backend", "ide", "issue tracking", "engineering teams",
      "build and ship", "ship faster", "deploy", "deployments", "devops",
    ],
  ],
  [
    "Cloud Infrastructure",
    [
      "agentic infrastructure", "infrastructure platform", "hosting platform", "global network", "scale", "deploy anywhere",
      "cloud", "cloud platform", "cloud infrastructure", "hosting", "servers", "kubernetes", "containers",
      "cdn", "edge network", "serverless", "compute", "virtual machines", "data center", "observability",
      "monitoring", "uptime", "networking", "load balancing", "infrastructure as code",
    ],
  ],
  [
    "AI / ML",
    [
      "ai", "artificial intelligence", "machine learning", "deep learning", "llm", "llms",
      "large language model", "generative ai", "genai", "foundation models", "neural", "computer vision",
      "ai agents", "ai-powered", "ai assistant", "copilot", "inference", "model training",
    ],
  ],
  [
    "Data & Analytics",
    [
      "analytics", "data platform", "data warehouse", "data lake", "lakehouse", "business intelligence",
      "dashboards", "insights", "metrics", "etl", "data pipeline", "data pipelines", "product analytics",
      "data teams", "sql", "reporting",
    ],
  ],
  [
    "Security",
    [
      "security", "cybersecurity", "secure", "identity", "authentication", "zero trust", "threat",
      "threats", "vulnerability", "vulnerabilities", "encryption", "compliance", "soc 2", "password manager",
      "firewall", "endpoint", "fraud prevention", "access management",
    ],
  ],
  [
    "HealthTech",
    [
      "health", "healthcare", "health care", "medical", "patients", "patient", "clinical", "clinicians",
      "telehealth", "telemedicine", "pharmacy", "wellness", "mental health", "doctors", "hospital",
      "hospitals", "therapy", "biotech", "care teams",
    ],
  ],
  [
    "E-commerce",
    [
      "e-commerce", "ecommerce", "online store", "online stores", "shop", "shopping", "retail", "retailers",
      "merchants", "checkout", "marketplace", "storefront", "sell online", "dtc", "direct-to-consumer",
      "fulfillment",
    ],
  ],
  [
    "Productivity",
    [
      "product development", "shared brain", "connected workspace", "team knowledge", "planning",
      "productivity", "collaboration", "collaborate", "workspace", "notes", "docs", "wiki",
      "project management", "tasks", "to-do", "calendar", "scheduling", "team communication", "messaging",
      "workflow", "workflows", "whiteboard", "knowledge base", "all-in-one workspace",
    ],
  ],
  [
    "EdTech",
    [
      "education", "learning", "learners", "students", "teachers", "courses", "online courses", "school",
      "schools", "university", "classroom", "tutoring", "edtech", "curriculum", "lessons",
    ],
  ],
  [
    "Climate",
    [
      "climate", "carbon", "carbon removal", "sustainability", "sustainable", "renewable", "renewables",
      "solar", "clean energy", "emissions", "net zero", "net-zero", "decarbonize", "electric vehicles",
      "ev charging", "batteries", "energy storage",
    ],
  ],
  [
    "Gaming",
    ["game", "games", "gaming", "gamers", "players", "esports", "game studio", "multiplayer", "game engine", "play now"],
  ],
  [
    "Media",
    [
      "media", "news", "journalism", "publishing", "publishers", "streaming", "video", "music", "podcast",
      "podcasts", "creators", "content creators", "entertainment", "films", "tv",
    ],
  ],
  [
    "HR & Recruiting",
    [
      "hr", "human resources", "hiring", "recruiting", "recruiters", "talent", "payroll", "benefits",
      "employee", "employees", "onboarding", "workforce", "people teams", "applicant tracking",
    ],
  ],
  [
    "Sales & Marketing",
    [
      "marketing", "marketers", "crm", "sales teams", "sales", "leads", "lead generation", "email marketing",
      "campaigns", "advertising", "ads", "seo", "customer engagement", "growth teams",
    ],
  ],
  [
    "Design",
    ["design", "designers", "design systems", "canvas", "prototyping", "prototype", "ui design", "design tool", "creative", "illustration", "mockups"],
  ],
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Pre-compile one matcher per keyword. Multi-word keywords tolerate any whitespace.
const MATCHERS = INDUSTRY_KEYWORDS.map(([industry, keywords]) => ({
  industry,
  patterns: keywords.map((k) => new RegExp(`(?<![a-z0-9])${escapeRegExp(k).replace(/\s+/g, "\\s+")}(?![a-z0-9])`, "gi")),
}));

function countMatches(re: RegExp, text: string): number {
  if (!text) return 0;
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text) && n < 3) n += 1;
  return n;
}

export interface IndustryText {
  /** Title, site name, og:title: what the company says it *is*. Weighted ×2. */
  strong: string;
  /** Descriptions and keywords. Weighted ×1. */
  weak: string;
}

const MIN_SCORE = 3;
const MIN_LEAD = 1.5;

export function scoreIndustries(text: IndustryText): Array<{ industry: string; score: number }> {
  return MATCHERS.map(({ industry, patterns }) => {
    let score = 0;
    for (const re of patterns) {
      // Each keyword contributes at most twice, so one repeated word can't dominate.
      score += Math.min(2, countMatches(re, text.strong)) * 2 + Math.min(2, countMatches(re, text.weak));
    }
    return { industry, score };
  }).sort((a, b) => b.score - a.score);
}

/** The single clear-winner industry, or undefined when the copy is ambiguous. */
export function guessIndustry(text: IndustryText): string | undefined {
  const [first, second] = scoreIndustries(text);
  if (!first || first.score < MIN_SCORE) return undefined;
  if (second && second.score > 0 && first.score < second.score * MIN_LEAD) return undefined;
  return first.industry;
}
