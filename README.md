# AX Face

Independent local-first Svelte console for Google's [Agent Executor](https://github.com/google/ax). Not affiliated with Google.

## Quick start

Requires Node.js 22+ and npm.

```sh
npm install
npm run dev
```

Open http://127.0.0.1:5173. The default is clearly labelled demo mode. Demo data and session activity are ephemeral.

## Live AX mode

Install and start AX according to its upstream quickstart, and confirm `ax get tasks` works in the intended cluster context. Then:

```sh
AX_FACE_LIVE=1 npm run dev
```

Windows users should run AX in its supported Linux environment (such as WSL2), not assume a native Windows binary. The bridge calls the installed CLI using fixed argument arrays. It uses the active AX context and selected atespace. No shell execution, cloud credentials, or arbitrary command input is exposed. AX_BINARY may be set locally to an alternate trusted executable.

The UI polls the four resource inventories every 15 seconds in live mode, shows task/resource definitions and supports suspend/resume. The task builder exports a JSON manifest (JSON is valid YAML); apply it manually using `ax apply -f <file>`, then resume the task with the CLI or console. The referenced workspace must already exist and supply a valid execution profile. No live create/delete, terminal, streaming logs, or real dependency graph yet.

## Architecture

Browser → Svelte 5 UI → local Vite middleware → AX CLI → AX gRPC control plane → Agent Substrate.

The inventory parser follows the tabular CLI output in upstream cmd/ax/main.go. AX is pre-stable; CLI output can change. Unexpected output fails explicitly. The bridge is for trusted local single-user development only: loopback binding and origin checks are not enterprise authentication. Do not expose the dev or preview server remotely or deploy it as-is to a shared network.

```sh
npm test
npm run build
npm run preview
```

The preview command is a local preview, not a production web server. Live integration requires an actual AX deployment; demo fixtures do not establish runtime compatibility. The activity page is a browser-session log, not a durable audit trail. No sensitive data should be placed in task goals or manifest config.

## Roadmap

- Actual gRPC typed resource client and paginated inventory
- Workspace/model/gateway manifest builders and explicit task submission
- Verified resource dependency graph, events and telemetry
- Authentication, RBAC, tenant isolation and durable audit before shared deployment

Upstream reference: https://github.com/google/ax/blob/main/cmd/ax/main.go and https://github.com/google/ax/blob/main/DESIGN.md.
