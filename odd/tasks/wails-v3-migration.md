# Wails v3 migration

Objective: move the desktop shell, bindings, dev loop and release pipeline from Wails v2.15.0 to Wails v3.1.0 with behavior parity.
Branch: `feat/wails-v3` from `dev`. Delivery: ask-on-risk; local work-unit commits, local merge into `dev` only on the owner's word, no push/PR. Runners: `go test`, Vitest via Bun, `ditto`, real `wails3` build.
Forecast: ~1,700 authored changed lines (T1 ~400, T2 ~600, T3 ~300, T4 ~150, T5 ~250), generated files excluded.

## Specs

- S1. "vamos a realizar la migración para wails v3, https://wails.io/migration/v2-to-v3/"
  Acceptance: `go.mod` has `github.com/wailsapp/wails/v3 v3.1.0` and no `wails/v2`; no Go or frontend file imports a v2 package, `wailsjs/`, `window.go` or `window.runtime`. Behavior parity with v2.15.0, each item observed in the real app:
  - starts hidden; closing the window hides it; the tray shows it again; Quit exits;
  - a second launch surfaces the running window (single instance, same lock id derivation);
  - coded binding errors reach the frontend with the ADR-032 code and message;
  - every backend event in `app_runtime_event_names.go` reaches its frontend listener;
  - open URL, copy to clipboard, folder/file/save dialogs (image and zip filters) work;
  - the dev-mode asset retry still covers Vite 502s under `wails3 dev`;
  - the cfclearance solver child (`webview2.RunSolverIfRequested`) still runs before the app starts;
  - Windows toast actions still open or run in background as today.
- S2. Release pipeline on v3: the Windows NSIS installer and the Linux package build in CI from a `vX.Y.Z` tag; the product version keeps exactly one source of truth; `bridge-release` skill and `DEPLOYMENT.md` describe the v3 commands.
- S3. Documentation and agent instructions describe v3: an ADR records the migration, ADR-018, `docs/architecture/contexts/desktop/overview.md`, `CLAUDE.md`/`AGENTS.md`, and the `bridge-data` and `frontend-render-smoke` skills (both `.claude` and `.agents` copies).

Assumptions (owner may override):
- A1. Linux keeps GTK3 + webkit2gtk-4.1 through the v3 `gtk3` build tag (v3.1.0 defaults to GTK4), so packaged runtime dependencies do not change.
- A2. `getlantern/systray` and `go-toast` stay; swapping to v3's native tray or notifications service is out of scope.
- A3. Binding DTO shape (classes vs `-i` interfaces) is decided in T2 from how the frontend uses `models.ts` today.

## Tasks

| ID | Specs | Route | Status | Commit / evidence |
|---|---|---|---|---|
| T1 | S1, S3 (desktop page) | inline | done | see L3 |
| T2 | S1 | inline (writer only on context backstop) | pending | — |
| T3 | S1, S2 | inline | pending | — |
| T4 | S2 | inline | pending | — |
| T5 | S3 | inline | pending | — |
| T6 | S1, S2 | delegated verifier (Risk item 5) | pending | — |

- T1. Go shell: install `wails3` CLI v3.1.0 (installed: v3.0.0-beta.15); `main.go` → `application.New`; `desktop.App` as a service (`ServiceStartup`/`ServiceShutdown` replace `OnStartup`/`OnShutdown`); window `Hidden` + close-to-hide hook; `SingleInstance`; `MarshalError` replaces `ErrorFormatter`; asset `Middleware`; runtime seams in `app_defaults.go`; `.golangci.yml` `wails-confined-to-edge` on the v3 path; Go tests; desktop architecture page.
- T2. Frontend: `wails3 generate bindings` replaces `generate-wails-bindings.mjs` output; `@wailsio/runtime` via `bun add`; 18 source adapters + `wails-bindings.helpers.ts` readiness model; `Events.On`; `url.helpers.ts`; ADR-032 error decoding; ~30 tests move off `window.go`/`window.runtime`.
- T3. Dev loop and build assets: `wails.json` → v3 project config/Taskfile; `build/` (NSIS templates, manifest, icons, `genicons` targets); version source; dev-server env detection in `asset_dev_retry.go`; `render:smoke`.
- T4. CI: `build-windows.yml`, `build-linux.yml`; `bridge-release` skill (both copies), `DEPLOYMENT.md`.
- T5. Remaining docs: new ADR, ADR-018, `CLAUDE.md`, `AGENTS.md`, `bridge-data` and `frontend-render-smoke` skills, other wails references.
- T6. Boundary verification: real `wails3` build + installer, `render:smoke`, and the S1 parity checklist in the launched app.

## Log

- L1 (2026-12-07, owner): "Wails acaba de volverse estable para desktop y es la versión recomendada, así que vamos a realizar la migración para wails v3, https://wails.io/migration/v2-to-v3/ . Será un super ODD"
- L2 (2026-12-07): Verified via Go proxy: `wails/v3 v3.1.0` is the latest non-prerelease (2026-11-01). wails.io returns 403 to automated fetch; guide read via Context7, APIs checked against the v3.1.0 module source. v3 does not depend on `wailsapp/go-webview2`, so cfclearance keeps its own v1.0.22. Frontend uses no localStorage/sessionStorage/indexedDB, so a WebView2 profile path change loses no user data. Explorer map: 6 non-test Go files import v2 (all in `main.go` + `internal/desktop`), one bound struct (`desktop.App`, 121 methods), 22 frontend files, ~30 tests.
- L3 (2026-12-07, T1): Go shell on v3. `desktop.Run` + `ShellOptions`; `App` is the only service (`ServiceStartup`/`ServiceShutdown`); `hideOnClose` hook (Quit destroys without it, checked in `application.go`); `MarshalError` puts coded JSON in `CallError.cause` (bindings.go); runtime seams keep their ctx signatures, defaults reach `application.Get()` and window `main`. Found and fixed: (a) v3 cancels the startup ctx on shutdown, so `shutdown` runs on `context.WithoutCancel`; (b) v3 Windows dialogs return `cancelled by user` where v2 returned `("", nil)`; the cfd error is internal to Wails, so `dialogSelection` matches the message; (c) dev retry: v3's proxy retries a refused dial ~2.45 s itself (measured: refused tcp4 dial is ~1 ms), so attempts 40 → 4 keep the ~10 s bound; proxy test now starts Vite at 3 s and fails with attempts=1 (hand mutation, 502). `go test ./internal/desktop/ .` green. ditto: 27 mutants, 15 killed, 12 survived = 10 window geometry/colour constants (INFRASTRUCTURE, skipped), `shell.go:87` `|| false` on clipboard SetText (IMPORTANT, needs a real clipboard), `main.go:24` println diagnostic (IMPORTANT, prose only); every in-scope mutant killed. `go get` raised x/crypto 0.57, x/net 0.60, x/oauth2 0.35. wails3 CLI v3.1.0 installed.
- L4 (2026-12-07, T1 gate): pre-commit failed on `binding-uses-handle` (ServiceStartup/ServiceShutdown are exported App methods) and gocognit 22 on `ensureRuntimeFunctions`. Fix without touching gates: lifecycle moved to a second service `appLifecycle` (keeps "every exported App method is a binding"); Wails-backed defaults moved to named funcs in `wails_runtime.go`.
- Next: T2 (frontend), delegated on the context backstop.
