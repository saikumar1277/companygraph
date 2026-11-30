<img width="1469" height="883" alt="Screenshot 2026-11-29 at 8 39 11 PM" src="https://github.com/user-attachments/assets/8be5f7f3-abe2-4bbf-ba41-2853ad88058d" />
<img width="1464" height="826" alt="Screenshot 2026-11-29 at 8 39 30 PM" src="https://github.com/user-attachments/assets/9e1c2766-6a61-428d-8802-23c33f92fb69" />


# CompanyGraph

A job-search tracker that shows your companies as an interactive force-directed knowledge graph, not a table.

Each person signs in with a username and a 4-digit PIN. Companies are saved in a Supabase database, so they sync across devices. No paid APIs are used.

## Run it

First set up the database and `.env.local` (see [Setup](#setup)), then:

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
- **Sample data.** Use the Data menu to load a sample dataset or 2,000 synthetic companies for stress testing. "Remove sample data" deletes only those records.

### Keyboard

| Key | Action |
| --- | --- |
| `/` or `⌘K` | Focus search |
| `N` | New company |
| `]` | Toggle sidebar |
| `Esc` | Close panel / clear search |
| `⌘V` / `Ctrl+V` | Paste a website link to add it (outside text fields) |

## Accounts & database

Companies are stored in **Supabase** (Postgres), one account per person:

- **Sign in with a username and a 4-digit PIN.** Usernames are unique, ignoring case ("Alice" and "alice" are the same name). Each account only ever sees its own companies.
- **Sync across devices.** The app keeps a local copy in the browser so the graph stays instant. It syncs with the database when you sign in, when the tab regains focus, and every 2 minutes. Signing out removes the local copy from that browser.
- **How the data is protected:**
  - The browser never talks to Supabase directly. The app's own server (the Next.js API routes) uses the service key and filters every query by the signed-in user.
  - Row Level Security is on with no policies, so Supabase's public key can read nothing.
  - Sessions are signed, httpOnly cookies that last 30 days.
- **How the PIN is protected:**
  - The 10,000 possible PINs are hashed with scrypt, a per-user salt and a server-side pepper.
  - Every sign-in attempt is counted in the database before the PIN is checked. The first wrong PIN is free. After that, each wrong PIN makes the account wait before the next try, and the wait doubles every time: 1 min after the 2nd, 2 min after the 3rd, 4 min after the 4th, then 8, 16, 32 min… up to 24 hours. The sign-in screen shows a countdown, and the right PIN resets the count.
  - The schedule lives in `LOGIN_BACKOFF` in `lib/server/auth.ts`.
  - Very common PINs such as 1234 and 0000 are refused at sign-up.
- **Trade-offs:**
  - There's no email recovery. A forgotten PIN can be reset by deleting the user's row in Supabase (Table Editor → `app_users`), which also deletes their companies, or by asking the app owner.
  - Someone who knows your username can make you wait by typing wrong PINs; that's the price of a short PIN.
  - Edits need a connection; offline edits aren't queued.
  - Free Supabase projects pause after a week without activity. Resume them from the dashboard.

### Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. In the project, open **SQL Editor → New query**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
   - If you ran an older `schema.sql` before, also run [`supabase/migrations/002_login_backoff.sql`](supabase/migrations/002_login_backoff.sql) once. The sign-in screen says so if it's needed.
3. Copy `.env.example` to `.env.local` and fill in:
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, from **Project Settings → API**.
   - `SESSION_SECRET` and `PIN_PEPPER`, two random strings. The file shows a command that generates them.
4. Run `npm run dev`. To deploy to Vercel, add the same four variables in the Vercel project settings.

Companies saved in a browser before accounts existed are offered for import the first time you sign in there.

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
