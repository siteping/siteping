# SitePing on SvelteKit, customized

The [`sveltekit`](../sveltekit) example, plus the application context: each feedback records which commit of the app it is about. Start from the other one if you don't need that. Feedback is kept in memory, so it runs with no database.

## Run it

```bash
bun install && bun run dev   # or: npm install && npm run dev
```

Open the URL Vite prints and look bottom-right. Click the button, draw a rectangle around anything, write a comment, send it: it comes back as a pin. Feedback lives until the dev server restarts.

## How it works

| File | Role |
|---|---|
| [`src/routes/api/siteping/+server.ts`](src/routes/api/siteping/+server.ts) | The endpoint: `@siteping/server`'s handler over a `MemoryStore`, one export per HTTP method. Built on the first request, so a production build never needs the key. |
| [`src/routes/+layout.svelte`](src/routes/+layout.svelte) | The widget, mounted in `onMount` — browser only, never during server rendering — and destroyed with the layout. |
| [`src/lib/server/version.ts`](src/lib/server/version.ts) | Which commit is running, stored in the `context` of each feedback — see [below](#which-version-a-feedback-is-about). |
| [`src/routes/+page.server.ts`](src/routes/+page.server.ts) | Gives the landing page the version it shows, with the tag and the date of the commit. Every visitor sees it: leave it out of a public site if that says too much. |
| [`src/env.ts`](src/env.ts) | Declares `SITEPING_API_KEY`: SvelteKit 3 only exposes declared variables, through `$app/env/private`. |

`forceShow: true` in the layout also shows the widget on `bun run preview` (a production build). On a real site, leave it out — the widget then shows in development only — or set it for your staging builds.

## Which version a feedback is about

Each feedback records the commit it was sent about, in its `context`:

```json
{ "program": { "commit": "bcbbea7b298ea6003cc58e0af77f4b5b5295001e", "uncommittedChanges": true, "runs": "development" } }
```

- **In development**, the server asks git at each feedback, so it is always the commit you are on.
- **In a build**, `vite.config.ts` stores the commit when the build is made: the server needs neither git nor the repository.
- **A build without the repository**, such as in a Docker image, takes the commit from `GIT_COMMIT`: `GIT_COMMIT=$(git rev-parse HEAD) bun run build`. `uncommittedChanges` is then `null`, as unknown. Without git or `GIT_COMMIT`, `commit` is `null` too.
- **For the tag and the date of the commit too**, call `fullBuildInfo()` instead of `runningVersion()` in the endpoint. Without the repository, they come from `GIT_VERSION` and `GIT_DATE`.

The endpoint sets it in the handler's `context` option, so it is what the server runs: a tab left open across a deployment may still show the previous version. The widget doesn't display it. With the dev server running, read it in the API's response:

```bash
curl "http://localhost:5173/api/siteping?projectName=sveltekit-customized-example"
```

It needs `@siteping/server` and `@siteping/adapter-memory` releases with the `context` field; earlier ones store no context, and `npm run check` rejects the option. Whoever may list feedback can read it.

## Put it in your own SvelteKit app

1. `npm i @siteping/widget @siteping/server @siteping/adapter-memory`
2. Copy `src/routes/api/siteping/+server.ts`, `src/env.ts`, `src/git-version.ts` and `src/lib/server/version.ts`.
3. Copy the `define` of `vite.config.ts` and the `imports` of `package.json`, and install `@types/node`.
4. Mount the widget in your root layout, as in `src/routes/+layout.svelte`.

On SvelteKit 2, read the key with `import { env } from "$env/dynamic/private"` instead and skip `src/env.ts`. The full walkthrough is on [siteping.dev/docs/frameworks/sveltekit](https://siteping.dev/docs/frameworks/sveltekit).

## Keep the feedback

Replace the `MemoryStore` with a store over your database — nothing else changes:

- PostgreSQL (Neon, Supabase…) or Turso with Drizzle: [`@siteping/adapter-drizzle`](https://siteping.dev/docs/adapters/drizzle)
- Prisma: [`@siteping/adapter-prisma`](https://siteping.dev/docs/adapters/prisma)

Before going live, set `SITEPING_API_KEY`: the handler refuses to start in production without it. With a key, reviewers without it can send feedback but not list pins — see [the security model](https://siteping.dev/docs/server#the-security-model-honestly).
