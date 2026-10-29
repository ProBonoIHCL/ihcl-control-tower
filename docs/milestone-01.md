# Milestone 01 boundaries

This is the IHCL S&S Control Tower application shell. It uses one Next.js project and one dedicated PostgreSQL Compose service. It does not implement the earlier FlexiCore business workflow yet.

Routes: `/`, `/my-work`, `/projects`, `/team`, `/reports`, `/settings`, and `/api/health`. Unknown sections return 404. The five future sections share a statically generated page implementation and unique page metadata.

Design: light neutral surfaces, restrained green accent, system fonts without remote font dependencies, text-only provisional branding, desktop sidebar and keyboard-accessible Radix mobile drawer. No official IHCL brand assets are used. All links navigate; no simulated actions or fictional operational metrics are present.

The health endpoint deliberately handles missing configuration as unavailable, keeping the shell usable during setup. Environment validation is lazy at the database boundary; build and client generation can run without secrets. Database credentials never reach client components.

References checked during implementation:

- [Next.js installation](https://nextjs.org/docs/app/getting-started/installation)
- [Prisma 7 configuration and adapters](https://www.prisma.io/docs/orm/v7)
- [shadcn/ui manual setup](https://ui.shadcn.com/docs/installation/manual)
- [PostgreSQL supported releases](https://www.postgresql.org/support/versioning/)

The npm registry's Prisma `latest` tag resolved to a release candidate, so the matched stable 7.10.1 CLI, client and adapter were chosen instead. Exact installed versions are recorded in package-lock.json. PostgreSQL 18.6 is pinned in Compose.

ESLint 9.39.5 is retained because the React, import and accessibility plugins in the official Next.js configuration do not yet declare ESLint 10 compatibility. npm reports ESLint 9 as deprecated. An ESLint 10 installation was checked and rejected because it produced invalid peer dependencies. Upgrade the lint toolchain together when those plugin constraints allow it; the application has no dependency on ESLint at runtime.
