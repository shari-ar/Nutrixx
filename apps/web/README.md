# Nutrixx Web

Deployable Next.js and HeroUI frontend for Nutrixx. It owns browser-facing
routing, presentation, accessibility, and interaction with the public API.

## Directory map

| Path                                  | Responsibility                                              |
| ------------------------------------- | ----------------------------------------------------------- |
| [`app/`](app/README.md)               | App Router routes, layouts, providers, and route boundaries |
| [`components/`](components/README.md) | Reusable application UI components                          |
| [`config/`](config/README.md)         | Web-only static metadata and navigation configuration       |
| [`lib/`](lib/README.md)               | Browser runtime services and adapter coordination           |
| [`public/`](public/README.md)         | Static assets served without transformation                 |
| [`styles/`](styles/README.md)         | Global CSS entry points and design-system integration       |
| [`types/`](types/README.md)           | Web-only TypeScript types                                   |

## Local development

For interrupted installs, see [catalog delivery](public/catalog/README.md)
and the distinction between [local cache files](cache/README.md) and browser storage.

For security updates, run `npx next upgrade --agent=security` from `apps/web`.
The [Next.js configuration](next.config.mjs) selects security upgrades. Keep
`next`, `@next/env`, and `eslint-config-next` pinned together in the
[web manifest](package.json) and refresh the lockfile from the repository root.

From the repository root:

```bash
npm ci
npm run dev --workspace=@nutrixx/web
```

Runtime settings are loaded from the repository root `.env` file. Start by
copying `.env.example` to `.env` from the repository root.

Next.js generates `next-env.d.ts` for the active development or production
mode. The generated file is ignored by Git, and `npm run typecheck` generates
route types before checking a fresh checkout.

The web app runs on `http://localhost:3000` and expects the API at the URL set
by `NEXT_PUBLIC_API_URL`.

## Checks

```bash
npm run check --workspace=@nutrixx/web
```

## Boundaries

- Prefer Server Components; add `'use client'` only at interactive boundaries.
- Keep environment validation in `@nutrixx/config`.
- Do not duplicate API schemas as handwritten frontend types.
- Keep domain calculations outside React components.
- Keep local-authority data inside browser adapters unless the user explicitly
  exports it or approves a named external-processing action.

[Applications](../README.md) · [Web-specific VS Code exceptions](.vscode/README.md) · [Browser workers](workers/README.md)
