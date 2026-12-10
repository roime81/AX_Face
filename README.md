# AX Face 0.3 — Live-only private agent control plane

Independent Svelte 5 console for Google's [Agent Executor](https://github.com/google/ax). No fork, runtime simulation, seeded resources, or sample-data fallback. Google AX is authoritative for tasks, workspaces, models and gateways. AX Face requires a persistent PostgreSQL database and an authenticated operator.

## Quick install (Linux / GitHub Codespaces)

Prerequisites: Node.js 22+, npm, and Docker with Compose v2 if using bundled PostgreSQL. Install the real Google AX CLI and configure its cluster separately.

```sh
git clone https://github.com/roime81/AX_Face.git
cd AX_Face
bash install.sh
```

The installer prompts for your operator name and actual authorized AX atespace(s), uses admin / admin for first-run operator bootstrap and generates a random database password when missing, writes a mode-0600 ignored .env, installs packages, builds the UI, starts the persistent PostgreSQL service, checks database connectivity, probes the AX runtime and starts the server. Existing non-empty credentials and volumes are retained. It does not install AX itself or create agent resources. An unavailable AX runtime remains explicitly unavailable.

For subsequent runs use `bash start.sh`. To configure without installing use `bash configure.sh`. To install/build without starting use `bash install.sh --no-start`. To check connectivity without starting PostgreSQL use `npm run doctor`. Direct `npm start` automatically loads .env but expects PostgreSQL already running. Shell/secret-store environment variables override .env. For external PostgreSQL set DATABASE_URL and AX_FACE_DB_MODE=external before configuration.

Open the printed browser origin and use the dedicated AX Face login page with AX_FACE_USER and AX_FACE_PASSWORD from your private .env or secret store. In Codespaces, the HTTPS origin is derived from CODESPACE_NAME and GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN and takes precedence over stale AX_FACE_ORIGIN settings in automatic mode. To deliberately use a custom reverse proxy, set AX_FACE_ORIGIN_MODE=explicit and AX_FACE_ORIGIN to its exact HTTPS origin. Open the application in the Ports tab, keep port 8080 Private, and never forward PostgreSQL. A previously configured loopback or old Codespaces origin is ignored automatically. For a custom forwarded port, set PORT before startup. Keep generated secrets out of logs and Git. Codespaces storage persists across ordinary restarts but deleting the Codespace can delete the local database volume; back up or use external PostgreSQL for durable hosting.

```sh
# Optional: explicitly keep the forwarded port private (after it is forwarded).
gh codespace ports visibility 8080:private -c "$CODESPACE_NAME"
```

## Configuration


| Variable | Required | Purpose |
|---|---|---|
| DATABASE_URL | Yes | PostgreSQL connection URL; configure verified TLS for remote DB |
| AX_FACE_USER | Yes | Initial operator login name (default admin) |
| AX_FACE_PASSWORD | Yes | Initial password only; admin bootstrap or at least 12 characters |
| AX_FACE_ATESPACES | Yes | Comma-separated real AX atespaces operator may access |
| AX_FACE_ORIGIN | For network | Exact browser origin (default http://127.0.0.1:8080) |
| AX_FACE_ORIGIN_MODE | No | auto (default) or explicit custom origin |
| AX_FACE_HOST | No | Listener (default loopback); network mode requires HTTPS proxy |
| AX_FACE_WRITE | No | Set 1 to allow AX resume/suspend; default read-only |
| AX_BINARY | No | Trusted CLI executable path; default ax on PATH |
| PORT | No | HTTP port, default 8080 |

```sh
npm install
npm run build
npm start
```

Open the printed browser origin and authenticate with configured credentials. Database schema is created transactionally at startup; no rows are seeded. Startup fails without PostgreSQL. If AX is down, the UI shows unavailable and unknown counts, never zeros or fake records. `npm run dev` also uses this authenticated server (no separate bypass). /healthz is process liveness; authenticated /readyz checks database access, not AX readiness.

For a network deployment use a trusted TLS reverse proxy, exact HTTPS origin, strong credentials and network restrictions to the backend; never expose plaintext HTTP. Apply least privilege to the service account's Kubernetes and database permissions. This is a single-operator deployment, not enterprise SSO or multi-tenant RBAC.

## Authentication

AX Face uses a dedicated Svelte sign-in page instead of HTTP Basic authentication. The public HTML and compiled assets contain no runtime records. All data APIs require an authenticated PostgreSQL-backed session; cross-origin API requests and mutations are rejected. The session cookie is HttpOnly, SameSite=Lax, and Secure with a __Host- prefix when the configured origin is HTTPS. Sessions expire after eight hours, survive server restart, and are revoked at sign-out. Changing credentials in Settings invalidates all prior sessions. Only hashed session tokens are stored. Failed login attempts are limited per server process; production multi-instance deployments still need proxy rate limiting and enterprise identity management. First-run private bootstrap defaults to admin / admin, and requires a password change before any AX data API is accessible. PostgreSQL is authoritative for credentials after initialization; changing .env does not overwrite the account. No public registration is provided.

In Codespaces, open the exact forwarded HTTPS URL printed at startup in a browser tab (not an embedded iframe). Cross-site top-level navigation to the public login shell is permitted, while cross-site API calls remain blocked. Keep the forwarded port private. Existing operator credentials and PostgreSQL data are preserved.

## Persistence

- ax_face_sessions: hashed session tokens, actor and expiry.
- ax_face_preferences: authenticated operator's selected atespace and theme.
- ax_face_inventory: latest successful real AX inventory observation per atespace, saved with timestamp. Never substituted for live data on failure.
- ax_face_drafts: operator-created task manifests scoped to operator and atespace. Save and export from task builder, manually review/apply using AX CLI; no automatic submission.
- ax_face_audit: append-only application events for draft saves and lifecycle requests/outcomes. A committed request precedes mutation; unknown or missing outcome requires reconciliation. Accepted means command acknowledgement, not task completion. The application displays the latest 100 records per atespace.

Back up PostgreSQL regularly (pg_dump or managed backup) and verify restoration. Protect stored task goals and resource metadata. Database retention, immutable external audit export, schema-version migration tooling and backup automation remain production work. No model API keys are stored by AX Face.

## Container

`docker build -t ax-face:0.3 .` packages a non-root console with PostgreSQL client dependencies. It does not bundle AX CLI/Kubernetes credentials. Host deployment is the supported initial live path. A future pinned runtime image must include a compatible AX CLI and carefully scoped credentials; no demo image is supplied.

## Verification

`npm test` includes real PostgreSQL persistence tests when DATABASE_URL is present. CI uses a disposable PostgreSQL service; test-only records never ship with the application. Browser tests use an absent AX executable to verify unavailable behavior, not fake AX responses. `npm run build` builds Svelte; `npm run test:e2e` uses the configured disposable database, operator and atespace. Do not run these tests against production.

Remaining: verified AX cluster integration, typed gRPC, actual task submission, SSO/RBAC, audit retention and durable backup policy, dependency lockfile, fully verified private Kubernetes deployment installer and air-gap packaging. CLI table parsing is version-sensitive; malformed responses fail visibly. No actual dependency graph is inferred from resource grouping.

### Login origin diagnostics

The browser uses same-origin fetch and a same-origin referrer policy. The API still rejects cross-site and sibling-site requests, explicit mismatched origins, and POST requests without the required application header. If Origin is missing or null, the fallback requires browser-controlled Sec-Fetch-Site: same-origin and the exact configured origin in X-AX-Face-Origin. No CORS exception or wildcard origin is enabled. If login fails, the UI displays the browser and configured origins plus a rejection reason; the server logs the reason without passwords, request bodies or cookies. Open the printed forwarded URL directly, not in an embedded frame. If a reverse proxy is used, it must preserve Origin, Sec-Fetch-Site and application request headers. Do not forward screenshots containing credentials.

### Change or reset administrator credentials

For a new private installation, sign in with `admin / admin` if no initial credentials were supplied. A mandatory change screen prevents access to any AX resources until you choose a password of at least 12 characters. To change your username/password later, go to Settings → Change username and password. The database stores a salted scrypt password hash; credential changes revoke all sessions. The original internal actor identifier remains stable, so preferences, drafts and audit history remain associated with the same operator.

For an existing installation, the original environment credentials are imported once. To deliberately reset to `admin / admin`, stop the server and run `npm run reset-admin -- --confirm`, then `./start.sh`. This resets only the operator credentials, not the database or resources. Do not expose a bootstrap account to the public internet. Non-loopback deployments must use a strong initial password or deliberately enable private bootstrap with AX_FACE_ALLOW_BOOTSTRAP=1. In Codespaces keep port visibility Private and change the password immediately. Origin checks remain unchanged.

### Codespaces proxy-rewritten Origin

If the page origin and configured origin match but GitHub's forwarding proxy rewrites the HTTP Origin header, AX Face can perform a private same-origin challenge. Only the current environment-derived Codespace HTTPS origin is eligible. The browser reads a random token from the same server and returns it in a custom request header along with the matching Secure, HttpOnly, SameSite=Strict, host-only cookie. The server still rejects cross-site/sibling-site fetch metadata, wrong page origins, missing/mismatched proof, and requests from other deployment profiles. No CORS relaxation, arbitrary forwarded-host trust, or authentication bypass is introduced. The frontend retries only requests rejected before execution. The diagnostic includes the sanitized received Origin when the challenge cannot be completed. Keep Codespaces ports private.
