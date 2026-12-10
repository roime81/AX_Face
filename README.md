# AX Face 0.3 — Live-only private agent control plane

Independent Svelte 5 console for Google's [Agent Executor](https://github.com/google/ax). No fork, runtime simulation, seeded resources, or sample-data fallback. Google AX is authoritative for tasks, workspaces, models and gateways. AX Face requires a persistent PostgreSQL database and an authenticated operator.

## Deployment (Linux host)

1. Install Node.js 22+ and a compatible Google AX CLI; configure AX/Kubernetes access and verify `ax get tasks` for your authorized atespace.
2. Use your existing PostgreSQL or start a private PostgreSQL 17 instance: copy `.env.example` to `.env`, fill the three POSTGRES variables with your own database name, user and password, then `docker compose up -d postgres`. The named volume persists across container recreation. Do not use `docker compose down -v` unless intentionally deleting the data.
3. Set the following environment variables in your shell or protected secret store. The Node server does not automatically read .env; DATABASE_URL must include URL-encoded credentials as necessary.

| Variable | Required | Purpose |
|---|---|---|
| DATABASE_URL | Yes | PostgreSQL connection URL; configure verified TLS for remote DB |
| AX_FACE_USER | Yes | Actual operator login name |
| AX_FACE_PASSWORD | Yes | Unique secret of at least 24 characters |
| AX_FACE_ATESPACES | Yes | Comma-separated real AX atespaces operator may access |
| AX_FACE_ORIGIN | For network | Exact browser origin (default http://127.0.0.1:8080) |
| AX_FACE_HOST | No | Listener (default loopback); network mode requires HTTPS proxy |
| AX_FACE_WRITE | No | Set 1 to allow AX resume/suspend; default read-only |
| AX_BINARY | No | Trusted CLI executable path; default ax on PATH |
| PORT | No | HTTP port, default 8080 |

```sh
npm install
npm run build
npm start
```

Open http://127.0.0.1:8080 and authenticate with configured credentials. Database schema is created transactionally at startup; no rows are seeded. Startup fails without PostgreSQL. If AX is down, the UI shows unavailable and unknown counts, never zeros or fake records. `npm run dev` also uses this authenticated server (no separate bypass). /healthz is process liveness; authenticated /readyz checks database access, not AX readiness.

For a network deployment use a trusted TLS reverse proxy, exact HTTPS origin, strong credentials and network restrictions to the backend; never expose plaintext HTTP. Apply least privilege to the service account's Kubernetes and database permissions. This is a single-operator deployment, not enterprise SSO or multi-tenant RBAC.

## Persistence

- ax_face_preferences: authenticated operator's selected atespace and theme.
- ax_face_inventory: latest successful real AX inventory observation per atespace, saved with timestamp. Never substituted for live data on failure.
- ax_face_drafts: operator-created task manifests scoped to operator and atespace. Save and export from task builder, manually review/apply using AX CLI; no automatic submission.
- ax_face_audit: append-only application events for draft saves and lifecycle requests/outcomes. A committed request precedes mutation; unknown or missing outcome requires reconciliation. Accepted means command acknowledgement, not task completion. The application displays the latest 100 records per atespace.

Back up PostgreSQL regularly (pg_dump or managed backup) and verify restoration. Protect stored task goals and resource metadata. Database retention, immutable external audit export, schema-version migration tooling and backup automation remain production work. No model API keys are stored by AX Face.

## Container

`docker build -t ax-face:0.3 .` packages a non-root console with PostgreSQL client dependencies. It does not bundle AX CLI/Kubernetes credentials. Host deployment is the supported initial live path. A future pinned runtime image must include a compatible AX CLI and carefully scoped credentials; no demo image is supplied.

## Verification

`npm test` includes real PostgreSQL persistence tests when DATABASE_URL is present. CI uses a disposable PostgreSQL service; test-only records never ship with the application. Browser tests use an absent AX executable to verify unavailable behavior, not fake AX responses. `npm run build` builds Svelte; `npm run test:e2e` uses the configured disposable database, operator and atespace. Do not run these tests against production.

Remaining: verified AX cluster integration, typed gRPC, actual task submission, SSO/RBAC, audit retention and durable backup policy, dependency lockfile, verified private deployment installer and air-gap packaging. CLI table parsing is version-sensitive; malformed responses fail visibly. No actual dependency graph is inferred from resource grouping.
