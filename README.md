# Le Syndic

A private phone web app for the residents of one house. `SPEC.md` says what it does, `docs/decisions.md` what was decided since, and `prototype.html` how it should look.

Phase 1 is built: sign-in, tasks, repeats, pricing, the points ledger, undo, Today, the house and Away mode. It is not deployed. The Docker and backup files come after the existing stacks have been inspected.

## Try it on your computer

You need Node.js 26, pnpm 12 and a PostgreSQL 18 that you can create databases in, for example:

```sh
docker run --rm -d --name le-syndic-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5432:5432 postgres:18
```

Then:

```sh
pnpm install
pnpm build
pnpm demo
```

Open http://localhost:3100 and pick a sample resident. The demo makes its own database, with a stand-in for Authentik, and deletes it when you stop. For a second person, use a private window.

If PostgreSQL is elsewhere, set `TEST_ADMIN_URL` to an administrator connection. The demo and the tests use it.

## Run it with a real database and Authentik

1. Copy `.env.example` to `.env` and fill it in. Never commit `.env`.
2. Load it into your shell: `set -a; . ./.env; set +a`
3. Create or update the tables: `pnpm db:migrate`
4. Create the house: `pnpm house create "Le Syndic" "Upstairs" "Downstairs"`
5. Approve each resident: `pnpm house add-resident --floor Upstairs --name Max --subject <subject> --founder`
6. Run `pnpm build`, then `pnpm start` and `pnpm worker` side by side.

The subject is the ID that Authentik sends for an account. If someone signs in before they are approved, they are refused and the app's log shows their subject.

`GET /api/health` answers 200 when the app can reach its database, and 503 when it cannot.

## Tests

```sh
pnpm lint && pnpm typecheck
pnpm test                    # rules, against a real PostgreSQL
pnpm build && pnpm test:e2e  # the built app, with several people signed in
```

The browser tests need Chromium: `pnpm exec playwright install chromium`, or set `CHROMIUM_PATH`. They save a picture of every screen in `test-results/screens`.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/server/ledger` | The only code that writes point entries |
| `src/server/permissions` | Who can see and do what |
| `src/server/views` | The only code that shapes what the API sends |
| `src/server/tasks`, `pricing`, `repeats`, `time` | The rules |
| `src/worker` | The once-a-minute check |
| `src/content/syndic.en.ts` | Le Syndic's lines. Add your own here |
| `messages/en.json` | All other interface text |
| `prisma/migrations/0002_rules` | Rules the database itself holds, such as the append-only ledger |
