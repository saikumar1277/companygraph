# CompanyGraph

A local-first job-search tracker. You see your companies as an interactive force-directed knowledge graph, not a table.

Everything is stored in your browser (IndexedDB). There are no accounts, no servers and no paid APIs.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start   # production
```

## Features

- **Graph view.** The graph is drawn on a canvas with physics, zoom, pan and node dragging. Nodes glow in their status color, and each node's name shows below it as you zoom in.
- **Grouping.** Nodes cluster by industry, location, status or first tag (use the selector at top-right). Companies are linked only when they share an industry, a city or tags. Each node keeps at most 4 of its strongest links, so edges stay sparse even with thousands of companies.
- **Hover and click.** Hovering a node shows a preview card and highlights its neighbors. Clicking a node opens the full editor in the sidebar.
- **Search.** Instant search covers names, URLs, domains, notes, locations, industries, tags and contacts. Matching nodes are highlighted and the rest are dimmed. Picking a result flies the view to that company.
- **Filters.** Status, industry, tag and quick-stat filters can be combined. The legend and the stat chips also work as filter toggles.
- **Quick add.** Type a website and press Enter. The name is filled in from the domain, and duplicates are blocked by their normalized domain (the database enforces a unique index). You're warned about a duplicate as soon as you type it.
- **Auto-fill from a link.** After you enter a website, the app reads the company's public homepage and fills in what it finds: name, description (into notes), careers page, LinkedIn, logo, and sometimes location, size and industry. It only fills empty fields and never overwrites anything you typed. If you press Enter before it finishes, the company is saved right away and the details are added a moment later. See [Auto-fill](#auto-fill) below.
- **Paste a link anywhere.** Copy a company URL, click the graph and press ⌘V. The add form opens with the lookup already running. Pasting a careers link (`acme.com/careers`) puts the homepage in Website and the link in Careers. Pasting a company that's already in the graph jumps to it instead.
- **Fill missing details.** The ✨ button in a company's header looks it up again and fills any blank fields. Data menu → "Auto-fill missing details" does the same for every company with blank fields (3 at a time, with progress and a Stop button). Sample data is skipped.
- **Logos.** Company logos appear in the editor header and hover card. If a logo can't load, the status dot is shown instead.
- **Autosave.** Edits save automatically, and invalid fields are held back and flagged. Deleting asks for confirmation and gives you a toast with Undo.
- **Import and export.** You can import CSV or JSON; common header aliases work, such as `Company`, `URL` and `Stage`. You can export the whole database as CSV or JSON.
- **Sample data.** Use the database menu to load a sample dataset or 2,000 synthetic companies for stress testing. "Remove sample data" deletes only those records.

### Keyboard

| Key | Action |
| --- | --- |
| `/` or `⌘K` | Focus search |
| `N` | New company |
| `]` | Toggle sidebar |
| `Esc` | Close panel / clear search |
| `⌘V` / `Ctrl+V` | Paste a website link to add it (outside text fields) |

## Auto-fill

The lookup runs on the app's own Next.js server (`app/api/enrich/route.ts`), because browsers can't read other sites directly. It uses no paid APIs and no AI. It fetches the homepage once and reads:

| Field | Source | How often it works |
| --- | --- | --- |
| Name | schema.org JSON-LD, `og:site_name`, then the page title (matched against the domain) | Almost always |
| Notes | `og:description` or the meta description | Almost always |
| Careers page | Links to `/careers` or `/jobs`, careers subdomains, job boards (Greenhouse, Lever, Ashby, Workable, Workday…), then a check for `/careers` and `/jobs` | Most sites |
| LinkedIn | `linkedin.com/company/…` links or JSON-LD `sameAs` | Most sites |
| Logo | `apple-touch-icon`, then large favicons, then the JSON-LD logo, then `/favicon.ico` | Almost always |
| Industry | Keyword scoring of the title, description and headings; left blank unless one industry clearly wins | Sometimes |
| Location, size | JSON-LD `address` and `numberOfEmployees` | Sometimes |

- **Limits.** It needs the app to run through `npm run dev` or `npm start`, not as a static export. Sites behind bot checks (for example a Cloudflare challenge) or sites that render only with JavaScript return little or nothing, and the app says so.
- **Safety.** Only public `http`/`https` hosts on ports 80 and 443 are fetched. Hostnames that resolve to private, loopback or link-local addresses are refused, and the same check runs on every redirect. Each lookup is capped at 8 s and 1.5 MB, and results are cached in memory per site for 24 h.

## Structure

```
app/                      Next.js entry (layout, page, theme tokens)
components/app/           CompanyGraphApp – state orchestration
components/graph/         NetworkGraph (canvas), stage, controls, legend, stats, hover preview
components/topbar/        Top bar, search, filters, import/export menu
components/sidebar/       Quick-add form, autosaving editor, overview, confirm dialog
components/ui/            shadcn/ui primitives
hooks/                    Live Dexie query, graph model (stable nodes), persistent UI prefs
lib/db.ts                 Dexie schema + validated CRUD, bulk import, duplicate detection
lib/graph.ts              Link building (bounded, windowed), cluster layout
lib/search.ts             Pre-lowercased search index
lib/import-export.ts      CSV/JSON parsing (header aliases) and export
lib/enrich/               Auto-fill: homepage parser, industry heuristic, guarded fetch,
                          merge rules (only blank fields) and the browser client
app/api/enrich/route.ts   Server route that performs the lookup
lib/sample-data.ts        Sample + synthetic stress datasets
types/company.ts          Strict domain types
```

## CSV format

Exports use these columns, and imports accept them (plus common aliases):

`name, website, careersUrl, linkedinUrl, location, industry, size, contactName, contactEmail, status, notes, tags, dateAdded, lastVisited, applicationDate, followUpDate, logoUrl`

`tags` are separated by `;`, `,` or `|`. `status` is one of `visited, researched, interested, contacted, applied, interviewing, offer, rejected`; looser spellings such as "Offer received" are mapped to these.
