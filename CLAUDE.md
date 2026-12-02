@AGENTS.md

# Project Aligner

Business software that keeps organizations aligned and accountable to their core mission.

## Roadmap
- The product plan lives in `docs/ROADMAP.md`: four phases (map the org, connect maps, source of truth, keep it alive). Read it before starting feature work, build toward the current phase, and update it when scope changes.

## Stack
- Next.js (App Router, `src/` dir) + TypeScript + Tailwind CSS
- AI: Vercel AI SDK (`ai`) with the Anthropic provider (`@ai-sdk/anthropic`); model set by `ANTHROPIC_MODEL`
- Hosting: Vercel (preview deploy on every PR, production on `main`)
- Data and auth: Supabase (Postgres, email + Google sign in) via `@supabase/ssr`; schema in `supabase/migrations/`
- Map canvas: React Flow (`@xyflow/react`) with dagre auto layout

## Data and auth
- `src/proxy.ts` refreshes the session and routes signed-out people to `/login`.
- Server code gets a user-scoped client from `src/lib/supabase/server.ts`; row level security decides every query. Never use a service-role key in the app.
- Organizations own maps: `maps.workspace_id` points to `organizations`, members of an organization can read all its maps, and only a map's author (`owner_id`) can edit it (admins can also delete). Organizations, members and invites go through `src/lib/orgs/repository.ts` and the server actions in `src/app/orgs/actions.ts`; new organizations and joining happen only through the `create_organization` and `accept_invite` database functions.
- The organization being worked in is remembered in the `aligner_org` cookie (`src/lib/orgs/session.ts`); a map page always shows the map's own organization.
- Map reads and writes go through `src/lib/maps/repository.ts`; server actions in `src/app/maps/actions.ts` re-check the session and validate input with zod.
- Map rules (adding nodes, variations, validation) are pure functions in `src/lib/map/`.
- Cache Components is on: anything that reads cookies or params must render inside `<Suspense>`.
- Google Docs linking uses only the `drive.file` scope and only reads file metadata (`src/lib/google/`). Refresh tokens are encrypted with `GOOGLE_TOKEN_ENCRYPTION_KEY` before they reach Supabase. Never request broader Google scopes without asking.
- Tests never call Google: stub `fetch`, or mock `@/app/maps/google-actions` in component tests.

## Conventions
- Server code calls Claude; never expose `ANTHROPIC_API_KEY` to the client.
- API routes live in `src/app/api/*/route.ts`. Shared UI in `src/components/`.
- Validate inputs with `zod`.
- Before finishing any task: `npm run check` (lint, typecheck, unit tests, build) must pass; also run `npm run test:e2e` when UI changes.

## Testing
- Tests never call the real Claude API. Create models only through `getModel()` in `src/lib/model.ts`; tests mock it with the helpers in `src/test/mock-model.ts`.
- Unit tests sit next to the code as `*.test.ts(x)` (Vitest). Component tests start with `// @vitest-environment jsdom`.
- Tests never call real Supabase: repository tests use `src/test/fake-supabase.ts`; component tests mock the server action modules.
- Row level security is tested against the real migrations in an in-memory Postgres (PGlite, `src/test/postgres.ts`, which stubs Supabase's `auth` schema). Any migration that touches policies needs a test there (see `src/lib/orgs/rls.test.ts`).
- Canvas component tests call `stubReactFlowDom()` from `src/test/react-flow-jsdom.ts` and select nodes with `fireEvent.click`.
- E2E tests live in `e2e/` (Playwright) and cover signed-out flows (CI has no Supabase project).
- CI (`.github/workflows/ci.yml`) runs all of this on every PR and push to `main`.

## Commands
- `npm run dev` start locally at http://localhost:3000
- `npm run build` production build
- `npm run lint` lint
- `npm run typecheck` TypeScript check
- `npm test` unit tests (Vitest); `npm run test:watch` to watch
- `npm run test:e2e` end-to-end tests (Playwright; reuses a running dev server)
- `npm run check` everything CI runs except e2e
