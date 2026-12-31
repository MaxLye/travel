# Adding your own features

You can keep your own features in your own project and use Easy Travel as its core, without changing any file in here. Updating then only means taking a newer version of the core. This also keeps the license simple: the MPL asks you to share the files of this project that you change, not the ones you add next to them.

[`test/extension`](../test/extension) is a small working example that uses every extension point. The tests run it on both kinds of server, so it always matches the current version.

## Setting it up

Add this repository to yours as a submodule in `core/` and make it an npm workspace, so there is only one copy of each package:

```bash
git submodule add https://github.com/MaxLye/travel.git core
```

```json
{ "private": true, "type": "module", "workspaces": ["core"] }
```

Then add these files. The example shows what is in them. The example is inside the core, so it reaches it with `../../`; in your project the way leads through `core/`.

| File | What it does |
|---|---|
| `register.ts` | Calls `extend()` from `core/worker/extend.ts` for the server |
| `src/register.ts` | Calls `extend()` from `core/src/extend.ts` for the pages |
| `worker.ts` | Start on Cloudflare: imports `register.ts`, then exports what `core/worker/index.ts` exports |
| `server/main.ts` | Start on Node: imports `register.ts`, then `core/server/main.ts` |
| `src/main.ts`, `index.html` | Start of the pages: imports `src/register.ts`, then `core/src/main.ts`, then your styles |
| `vite.config.ts` | `mergeConfig()` of the one in the core, with your folder as `root` |
| `wrangler.jsonc` | Only for Cloudflare |

The order matters: `extend()` has to be called before the core starts. If it is too late, it says so and stops.

Set `APP_ROOT` to your folder when you run the scripts and tests of the core. They then use your settings, `wrangler.jsonc`, `dist/` and `data/`:

```bash
APP_ROOT=$PWD node --env-file=.env --import tsx server/main.ts
APP_ROOT=$PWD node --env-file=.env --import tsx core/scripts/admin.ts <username>
APP_ROOT=$PWD node --import tsx core/server/watch.ts core/worker core/shared core/server   # restarts after a change
APP_ROOT=$PWD node --import tsx core/test/e2e/run.ts d1 test-results                       # the core's browser tests on your version
```

## Server

`extend()` takes any of these. `worker/extend.ts` describes each one.

- `routes`, `direct`, `open`: Hono routes that need signing in, that need signing in but don't wait in line, and that work without signing in. With the same method and path as a built-in route, yours runs first: it replaces the built-in one, or hands over to it with `next()`. Give every route its own method and full path; wildcards are refused, because they could open more than you meant to.
- `raw`: paths that need the body exactly as it was sent, for example to check a signature.
- `userColumns`, `tables`: more columns in `users`, and more tables. MySQL adds them when the server starts. On D1 they need a migration.
- `me`, `guest`: add fields to the answers of `GET /me` and `GET /site`.
- `web`: answers page requests itself, or changes the home page before it is sent. Cloudflare only; on Node, do this in your web server.

To write an entry in the site admin's change log, use `note()` from `worker/routes/admin.ts` in the same batch as the change.

Migrations for D1 have to be in one folder. Copy the ones in `core/migrations` into yours, and do that again for new ones after an update. Start the names of your own with a date, like `20270101_motto.sql`, so they sort after `0001_init.sql`; new ones in the core are named the same way.

## Pages

- `pages`: more pages. One with the `name` of a built-in page (see `src/router.ts`) replaces it.
- `extras`: a component for each place where the core has an `<Extra>`. `Spot` in `src/extend.ts` lists the places and what each one passes on.
- `story`: how the change log shows your entries.
- `guide`: your own user guide instead of the built-in one. To make one from ours, write a `guide/build.ts` that changes `BOOKS` from `core/guide/book.ts` and then imports `core/guide/build.ts`. With `APP_ROOT` set, the pictures and PDFs go into your own `src/guide/`. `GUIDE_SITE` is the address shown in the pictures.

## Texts and types

`addTexts()` in `shared/i18n/index.ts` adds translations, and can also replace a text of the core. Call it on both sides if both use the texts.

To add fields to the formats of the core, extend `User` and `Env` in `worker/types.ts`, and `MoreUser`, `MoreMe`, `MoreGuest` and `Changes` in `shared/types.ts`, with `declare module` (see `shared.ts` in the example).

## What stays the same

Extension points keep working within a major version. Everything else in the core may change at any time, including components and functions you import from it, so run your tests after an update. If you need an extension point that doesn't exist yet, open an issue or a pull request.
