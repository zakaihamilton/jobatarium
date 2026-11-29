<!-- BEGIN:nextjs-agent-rules -->

## Next.js documentation

This repository uses a recent Next.js version with breaking changes. Before writing Next.js code,
read the relevant guides in `node_modules/next/dist/docs/` and follow their current App Router
conventions.

<!-- END:nextjs-agent-rules -->

## UI preview

Keep `/ui-preview` outside authenticated layouts. It must return not found outside local development,
use synthetic fixtures, and never call live APIs or mutate data.

## Secrets and job execution

Never expose Perminister client secrets, API keys, database credentials, or Spaces credentials to
browser code. Workers only execute named, worker-configured handlers; job payloads never supply shell
commands or network endpoints.
