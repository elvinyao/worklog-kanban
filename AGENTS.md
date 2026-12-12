# Repository Guidelines

## Project Structure & Module Organization

Chromium MV3 browser extension overlaying personal Jira / Mattermost previews onto **Focalboard** and **Kaneo** kanban pages (no self-hosted board backend). See [开发指导](docs/开发指导.md) for setup and workflows.

- `src/extension/`: MV3 service worker (`worker.ts`), isolated content script overlay (`content.ts`, `hosts.ts`, `overlay-ui.ts`), settings & permissions (`settings.ts`, `options.*`), and manifest.
- `src/adapters/`: Jira REST v2 and Mattermost API v4 read-only HTTP fetchers (`jira.ts`, `mattermost.ts`, `http.ts`).
- `src/contracts/`: site config (`focalboardBaseUrl`, `kaneoBaseUrl`, `jiraBaseUrl`, `mattermostBaseUrl`, `jiraProjectKeys`), resource parsing, and preview message validation.
- `src/shared/`: preview state store (`preview-store.ts`), safe Markdown/avatar sanitization (`safe-content.ts`), and i18n (`i18n.ts`, `messages.ts`).
- `dummy/`, `src/dummy/`: synthetic Focalboard, Kaneo, Jira 9.7, and Mattermost v4 local test servers.
- `tests/{frontend,backend,e2e}/`, `tests/fixtures/`: Vitest unit tests, pytest dummy/build tests, and Playwright extension E2E tests.
- `scripts/`, `tools/`, `config/`, `docs/`: Vite build, boundary verification, dev server runner, and documentation.

## Build, Test, and Development Commands

Run commands from the repository root through `bash .agent/run.sh`. Never invoke `docker run` directly or fall back to host execution.

| Command | Purpose |
| --- | --- |
| `bash .agent/run.sh python -m tools.sync_deps` | Bootstrap or synchronize locked dependencies. |
| `bash .agent/run.sh npm run build` | Build dummy dev extension (`dist/extension-dummy`) and dummy controls. |
| `bash .agent/run.sh npm run build:production -- --config <file> --output dist/extension` | Build production extension bundle (no dummy assets). |
| `bash .agent/run.sh python -m tools.dev` | Serve synthetic Focalboard/Kaneo (`:4173`), Jira (`:4180`), Mattermost (`:4181`). |
| `bash .agent/run.sh npm run check` | Run TypeScript typecheck, Python compile check, and boundary checks. |
| `bash .agent/run.sh npm run test:unit` | Run Vitest unit tests. |
| `bash .agent/run.sh python -m pytest tests/backend -q` | Run dummy & build tests. |
| `bash .agent/run.sh npm run test:e2e` | Run Playwright extension E2E tests. |

## Security & Configuration

Keep credentials and personal previews out of storage and logs; never bridge preview data over `window.postMessage` to host pages. Use ignored `config/*.local.json` for real site addresses. Keep runtime pins aligned across `.python-version`, `.nvmrc`, `package.json`, `pyproject.toml`, `.agent/run.sh`, and `.agent/Dockerfile`.
