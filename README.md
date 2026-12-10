# AX Face 0.2 — Private agent control plane

An independent, local-first Svelte 5 operator console for Google's [Agent Executor](https://github.com/google/ax). No fork required; not affiliated with Google.

## Quick start

Node.js 22+.

```sh
npm install
npm run dev
```

Open http://127.0.0.1:5173. Demo data and browser activity are ephemeral. The dashboard includes inventory topology, task inspection, lifecycle confirmation, responsive navigation and a persistent light/dark theme.

## Private single-operator deployment

Build and use the standalone HTTP server, not Vite:

```sh
npm run build
npm start
```

Default: loopback-only demo at http://127.0.0.1:8080. No live AX runtime is bundled. For live mode, first install AX according to upstream documentation and confirm `ax get tasks` in the intended cluster context.

```sh
export AX_FACE_LIVE=1
export AX_FACE_ORIGIN=http://127.0.0.1:8080
export AX_FACE_ATESPACES=default
# Set AX_FACE_PASSWORD to a unique random secret of at least 24 characters via a protected environment or secret store.
npm start
```

Live mode requires Basic authentication (default username operator), and is read-only unless AX_FACE_WRITE=1. Configure AX_FACE_USER if needed. Use HTTPS via a trusted reverse proxy or an authenticated SSH tunnel; never expose the plaintext HTTP listener directly to a network. For a network-bound listener explicitly set AX_FACE_HOST, a strong password and an HTTPS AX_FACE_ORIGIN; restrict network access to the TLS proxy. The CLI process runs with the service account's privileges; apply least privilege in AX/Kubernetes. Scope access via AX_FACE_ATESPACES; this is a single-operator allowlist, not multi-tenant RBAC. AX_BINARY may select a trusted executable. Do not put passwords in the repository. If reverse-proxied, strip untrusted forwarding headers and do not expose the backend port.

The server provides CSP, anti-framing, no-store API responses, authenticated access, origin checks, fixed CLI arguments, bounded concurrency and a health endpoint. Lifecycle outcomes are emitted as JSON to stdout, which must be collected externally for retention. The browser Activity view is session-only. Raw resource definitions may contain sensitive configuration: only authorized operators should have access. Basic auth does not implement SSO, per-user roles, session revocation or rate limiting; deploy behind a proxy with those protections as appropriate.

## Container

```sh
docker build -t ax-face:0.2 .
```

The non-root image contains the standalone UI server and demo fixtures, NOT the AX CLI or AX runtime. To serve it beyond container loopback, configure the network-mode settings above and a TLS reverse proxy on a private network. Do not publish the backend HTTP port publicly. Native host deployment is the supported initial live path; a version-pinned AX-enabled image and Kubernetes deployment are future work.

## Task builder

Demo tasks are simulations. The JSON export is a draft based on upstream Task examples, including a runner image, executable, goal and workspace. Review against the installed AX version and add approved model/gateway/resource configuration as appropriate. No automatic live submission or arbitrary shell endpoint is exposed.

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

CI runs bridge unit tests, the production build and browser tests against the standalone server. Live integration requires a real AX deployment. Inventory uses the upstream CLI tabular format, which can change; errors are surfaced, not silently fabricated. Topology is a resource grouping, not a discovered dependency graph.

## Remaining production gates

- Pin dependency lockfile and AX runtime compatibility; replace text parsing with typed gRPC.
- Verify live execution on a supported Kubernetes/Agent Substrate deployment.
- Enterprise OIDC/SSO, per-user authorization, tenant isolation, rate limiting and durable audit collection.
- Signed images, vulnerability scanning, tested Helm/air-gap installers, backup and recovery.
- Real workflow graph, observability and model provider integration.

References: https://github.com/google/ax/blob/main/cmd/ax/main.go and https://github.com/google/ax/blob/main/examples/antigravity/task-agent.yaml.
