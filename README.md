# OpenCode Code Review

An OpenCode V2 plugin that reviews changes with a model of your choice, runs deterministic validation, scans diffs for credentials and enforces configurable quality gates.

## What it does

- Reviews the working tree (`git diff HEAD`, including untracked text files) or a full-project source snapshot.
- Uses OpenCode's own model infrastructure. Choose any enabled model in **Settings → Code Review**, or inherit the OpenCode default.
- Runs project validation: test script, build script, lint, type-check and available security scanners (gitleaks/trivy). It never uses `npx` to install tools on demand.
- Scans added diff lines for private keys, AWS/GitHub/Slack tokens, JWTs, bearer tokens and credential assignments. Values are redacted before they reach the model or a report.
- Normalises model output defensively. Malformed output withholds approval instead of being treated as a pass.
- Enforces quality gates: passing tests, successful build, security scan, and open critical/high findings.
- Posts review results as a session message. Optionally reviews automatically when a session becomes idle.
- Produces Markdown, JSON and SARIF 2.1.0 output.

## Requirements

- OpenCode Desktop 2.4.6 or newer with plugin support.
- Node.js 22 or newer.
- `git` on `PATH`.
- A configured OpenCode provider. The review model does not need to be declared under `providers` in `opencode.json`; it may be entered directly as `providerID/modelID` in Code Review settings. Local providers can be selected with local-only inference enabled.

## Install

From this repository:

```bash
npm install
npm run build
npm run install:opencode
```

The installer:

- builds the server and GUI bundles;
- copies the package into `~/.config/opencode/plugins/code-review/`;
- installs runtime dependencies there if they are missing;
- registers the plugin **directory** in `~/.config/opencode/opencode.json` without disturbing other plugins;
- moves legacy V1 command files into `commands/.code-review-v1-backup/`.

Restart OpenCode Desktop (or run `opencode-cli service restart`) after installing so the server part reloads. GUI bundle changes are picked up without a server restart.

Useful options:

```bash
node scripts/install-opencode.mjs --skip-build
node scripts/install-opencode.mjs --skip-deps
node scripts/install-opencode.mjs --config-dir /path/to/opencode --plugin-dir /path/to/plugin
```

Verify an installation:

```bash
./verify-install.sh
```

## Settings

Open **Settings → Code Review**.

| Setting | Effect |
|---|---|
| Enable Code Review | Allows reviews, commands and automatic review. |
| Auto-review changes | Reviews once per distinct working-tree diff when a session becomes idle. |
| Run tests automatically | Detects and runs the project test command. |
| Run security checks | Runs available security scanners; the built-in secret scan always runs. |
| Code review model | Selects an available model in `providerID/modelID` form. The empty choice inherits OpenCode's default model. Models do not need to be declared under `providers` in `opencode.json`. |
| Custom model reference | Enter any `providerID/modelID` that the provider serves, including a model OpenCode does not list. Press Enter to apply; leave empty to inherit the default. |
| Local-only inference | Refuses to send code to a provider that is not a known local provider. |
| Review depth | Quick, standard, deep, security or full project. |
| Quality gates | Require passing tests, successful build, security scan, and block open critical/high findings. |

Settings are persisted by the server through OpenCode storage and shared by the GUI and every command. The GUI loads and saves them through the plugin RPC bridge, so a settings change takes effect immediately.

If a gate is enabled but its check cannot be detected, the gate fails. Disable the gate when a project genuinely has no such command.

## Commands

Commands are registered by the plugin's server part and use the same saved settings. Review commands post an immediate **Code review initiated** response and show a live progress bar at the bottom of the OpenCode window while validation and model review run.

| Command | Function |
|---|---|
| `/review` | Review current working-tree changes. |
| `/review-full` | Review a full-project source snapshot. |
| `/review-security` | Run a security-focused review. |
| `/validate` | Run detected validation and security checks without calling a model. |
| `/review-status` | Show settings and `git status`. |
| `/review-settings` | Point to the settings page. |

## Configuration file schema

`config/schema.json` documents the settings shape used by the engine. Runtime settings live in OpenCode's plugin storage; the standalone JSON schema is provided for tooling and project configuration examples.

## Security notes

- The diff is scanned and credential values are redacted **before** the model call.
- Reports, JSON, SARIF and validation output are redacted again before leaving the process.
- Model output is untrusted: severity values are normalised, missing fields are filled safely and malformed structured output blocks approval.
- Validation commands are discovered from project configuration. A missing command is reported as `configured: false`, never as a silent pass.
- Shell commands are spawned without a shell, and only project-local binaries are used for optional linters.

## Development

```bash
npm run typecheck   # TypeScript, including tests
npm test            # node:test suite
npm run verify      # typecheck + tests
npm run build       # clean dist, compile server, bundle GUI
```

### Layout

- `src/index.ts` — V2 server plugin: storage, model resolution, RPC, commands, automatic review.
- `src/gui-experimental.tsx` — V2 settings page, bundled to `dist/gui-experimental.cjs`.
- `src/contract.ts` — shared RPC contract between GUI and server.
- `src/prefs.ts` — flat GUI/RPC preferences and conversion to engine settings.
- `src/settings.ts` — settings types, defaults and defensive merge.
- `src/modelProvider.ts` — model reference parsing, cooperative cancellation and host adapter.
- `src/gitIntegration.ts` — diffs, full-project snapshots and status.
- `src/validationEngine.ts` — project validation command detection and execution.
- `src/secretScanner.ts` — credential detection and redaction.
- `src/reviewAgent.ts` — prompt construction and structured model output parsing.
- `src/qualityGates.ts` — gate evaluation.
- `src/reviewReport.ts` — Markdown, JSON and SARIF rendering.
- `src/workflowOrchestrator.ts` — end-to-end review cycle.

## Known limitations

- Automated repair, planning/coding/tester model routing, review history and project-specific overrides are not implemented yet. They are roadmap items in `PRD.txt`.
- Full-project review sends a size-limited snapshot and reports omitted files.
- External scanners are used only when already configured or installed in the project.
