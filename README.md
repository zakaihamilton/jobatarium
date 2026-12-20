# Jobatarium

Jobatarium is an invite-only dashboard and durable queue for work executed by local machines. Next.js provides the dashboard and API; a separate Node worker polls the queue, runs handlers configured on that machine, and reports progress and results.

## Stack

- **Perminister** provides invite-only login, organization access checks, and service-principal worker keys.
- **Nanogres** provides PostgreSQL using short-lived Vercel workload identity credentials.
- **DigitalOcean Spaces** stores private input and output files in a dedicated S3-compatible bucket.
- **Visitoring** tracks dashboard page views when a site key is configured. Job payloads and results are never sent to analytics.
- **Panel Frame UI** provides the dashboard shell and controls. **UI Preview Kit** provides the local-only `/ui-preview` route.
- **Repnix** runs the required repository guardrails in CI.

## Local development

Requirements: Node.js `24.22.1`, pnpm `12.18.0`, and a local PostgreSQL server.

1. Copy `.env.example` to `.env.local` and set `LOCAL_DATABASE_URL` to a local-only PostgreSQL URL. The default example expects `jobatarium:jobatarium@localhost:5432/jobatarium`.
2. Install dependencies with `pnpm install`.
3. Apply the schema with `pnpm db:migrate`.
4. Configure the Perminister consumer app and Spaces bucket using the sections below.
5. Start the dashboard with `pnpm dev`.
6. Open `http://localhost:3000/ui-preview` to review synthetic screens without signing in.

The app refuses non-loopback `LOCAL_DATABASE_URL` values. In Vercel deployments, set `VERCEL=1` (Vercel sets this automatically); the app then uses Nanogres workload identity rather than the local URL.

## Perminister setup

Register an invite-only consumer app for `jobatarium` and configure the local and deployed origins. Set these environment variables:

- `PERMINISTER_URL`
- `PERMINISTER_APP_CLIENT_ID`
- `PERMINISTER_APP_CLIENT_SECRET`
- `PERMINISTER_PRODUCT_ID=jobatarium`
- `JOBATARIUM_APP_ORIGIN` (for example `http://localhost:3000` locally and your HTTPS origin in production)

Register this exact redirect URI for each origin:

```text
{JOBATARIUM_APP_ORIGIN}/auth/perminister/callback
```

Define these exact action names in reusable product permission sets:

- **Jobatarium Member:** `jobatarium:jobs:read`, `jobatarium:jobs:submit`.
- **Jobatarium Admin:** member actions plus `jobatarium:jobs:manage`, `jobatarium:workers:manage`, and `jobatarium:settings:manage`.
- Worker service-principal keys use only `jobatarium:jobs:claim`, `jobatarium:jobs:report`, and `jobatarium:workers:heartbeat`.

Assign the member set to invited product members and the admin set to product owners or admins. The app creates worker keys with only the three worker actions; do not grant those actions to regular members.

Users must be invited to the Jobatarium product through Perminister. The app does not expose self-registration.

## Nanogres PostgreSQL

Create a dedicated `jobatarium` database and workload roles in Nanogres. Set `NANOGRES_ORGANIZATION_ID`, `NANOGRES_DATABASE`, `NANOGRES_RUNTIME_ROLE`, and `NANOGRES_MIGRATION_ROLE`. The runtime role needs normal table read/write access; the migration role needs permission to create tables and indexes. Set `NANOGRES_MIGRATION_OWNER_ROLE` to the owner role Nanogres returns for the migration role. The migration script assumes that role before applying schema changes. The app uses the Nanogres workload identity endpoint in `NANOGRES_IDENTITY_URL` and Vercel OIDC on deployed requests.

Run `pnpm db:migrate` against the configured database before serving production traffic. Local migrations may use `LOCAL_DATABASE_URL`; migrations read `.env.local` automatically.

## System Concepts completion callbacks

To refresh session metadata after transcription jobs finish, set `SYSTEMCONCEPTS_JOBATARIUM_CALLBACK_URL` to the deployed System Concepts `/api/jobatarium/completions` endpoint and set `SYSTEMCONCEPTS_JOBATARIUM_CALLBACK_SECRET` to the same private value used by System Concepts as `JOBATARIUM_CALLBACK_SECRET`. The completion dispatcher runs immediately after a successful job report and retries pending notifications from the five-minute Vercel Cron. Configure `CRON_SECRET` for that cron route.

## Private artifact storage

Create a **new, private DigitalOcean Spaces bucket** for Jobatarium artifacts. Keep it separate from PostParticle. Set:

- `ARTIFACTS_SPACES_ENDPOINT` (for example `https://nyc3.digitaloceanspaces.com`)
- `ARTIFACTS_SPACES_REGION` (for example `nyc3`)
- `ARTIFACTS_SPACES_BUCKET`
- `ARTIFACTS_SPACES_ACCESS_KEY`
- `ARTIFACTS_SPACES_SECRET_KEY`

Configure bucket CORS to allow your dashboard origin, `PUT` requests, and the headers the browser sends for signed uploads. Add localhost only to the development bucket policy. The app transfers files directly through signed 8 MiB multipart URLs; files are capped at 1 GiB. The server-side credential is never sent to a browser. Set a bucket lifecycle rule to abort incomplete multipart uploads after one day as a backstop.

## Local worker

Register a worker from **Workers**. The dashboard provisions an organization-scoped Perminister integration key, downloads a credential-free `jobatarium.worker.template.json`, and shows a short-lived pairing code. Redeem the code on the worker machine; the CLI receives the key directly from Jobatarium and saves it in a private local config file. Pairing codes expire after five minutes and can be used once.

```sh
pnpm install
pnpm worker pair <PAIRING_CODE>
pnpm worker
```

Keep the template private if it contains local tool settings. The paired `jobatarium.worker.json` is written with owner-only permissions and is ignored by Git.

The default worker configuration runs `demo.echo`. Its `handlers` array is the local execution allowlist:

```json
[
  { "kind": "demo.echo", "handler": "demo.echo" },
  {
    "kind": "ollama",
    "handler": "ollama.generate",
    "url": "http://localhost:11434",
    "models": ["qwen3:8b"],
    "defaultModel": "qwen3:8b"
  },
  {
    "kind": "mcp",
    "serverId": "notes",
    "command": "node",
    "args": ["./notes-mcp-server.mjs"],
    "outputRoots": ["./outputs"],
    "tools": [{ "handler": "mcp.notes.search", "tool": "search_notes" }]
  }
]
```

Ollama is restricted to a loopback URL and configured model names. MCP uses stdio and only the configured server command and tool names; job payloads provide tool arguments but cannot provide a command, server, or endpoint. The worker downloads input artifacts to a temporary directory and removes them after each run. Default concurrency is one; lease, heartbeat, concurrency, and poll settings can be changed in the local config.

MCP handlers can upload output files by returning `structuredContent.artifacts` entries with a `path` inside one of the configured `outputRoots`. Relative roots resolve from the MCP handler's `cwd` (or the worker's current directory when `cwd` is omitted). Output files must be regular files from 1 byte through 1 GiB; symlinks that resolve outside the configured root are rejected.

From **Workers**, pause a worker to stop it claiming new jobs while allowing already-running jobs to finish and report results. It stays connected and resumes claims without a restart. Rotate a worker credential from the dashboard, then redeem the new one-time pairing code on the worker machine and restart it. The CLI atomically replaces the local config. Disabling a worker disables its Perminister integration and revokes access.

## MCP job submission

On the **Workers** page, an organization admin can create an MCP producer key. The downloaded file contains the API origin, organization ID, and one-time producer token. Keep the token private and configure Claude as the MCP client to connect to:

```text
{JOBATARIUM_API_URL}/api/mcp?organizationId={JOBATARIUM_ORGANIZATION_ID}
```

Use `JOBATARIUM_PRODUCER_TOKEN` as the bearer token. Stepper runs separately as the worker and advertises the handlers configured in its local worker config. The MCP server exposes `list_handlers`, `submit_job`, and `get_job`; the last tool returns status, result, and output artifact metadata with short-lived download URLs for ready files. For an MCP handler, Stepper invokes only the server command and tool mapped in its private worker config. The agent cannot add a command, MCP server, network endpoint, or unconfigured handler through the job payload.

## Deploying to Vercel

1. Add the environment variables from `.env.example` to the Vercel project. Set `JOBATARIUM_APP_ORIGIN` to the production HTTPS origin and configure the same Perminister callback.
2. Configure Nanogres workload identity for the Vercel project and runtime/migration roles.
3. Create the private Spaces bucket and set its CORS policy for the production origin.
4. Set `CRON_SECRET`; `vercel.json` schedules the retention and artifact cleanup route once per day.
5. Configure a Visitoring site key in `NEXT_PUBLIC_VISITORING_SITE_KEY` and, if needed, its tracker origin in `NEXT_PUBLIC_VISITORING_BASE_URL`.
6. Production Vercel builds apply pending schema migrations before building the app. Preview builds skip migrations.

`/api/health/live` checks process availability. `/api/health/ready` performs a database readiness query. The cron endpoint accepts Vercel's `Authorization: Bearer $CRON_SECRET` header.

## Guardrails and checks

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm health
```

`pnpm health` runs Repnix repository checks. `/ui-preview` uses synthetic fixture data and returns not found outside local development. All queue and artifact API routes authorize each request through Perminister and enforce organization ownership in PostgreSQL.
