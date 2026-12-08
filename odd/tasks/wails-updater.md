# Wails v3 in-app updater

Objective: Bridge updates itself through Wails v3.1.0 `app.Updater`, which needs a per-user Windows install, a signed bare-exe release asset and release notes that ask users to remove the per-machine version first.
Branch: `feat/wails-updater` from `dev`. Delivery: local work-unit commits, local merge into `dev` only on the owner's word, no push/PR. Runners: `go test`, `ditto`, Vitest via Bun, real `wails3 package` + install on Windows 11.
Forecast: ~600 authored changed lines (T1 ~80, T2 ~300, T3 ~120, T4 ~100), generated files excluded.

## Specs

- S1. "Hay que adaptarse al updater de wails."
  Acceptance: on Windows the installed app initializes `app.Updater` against this repo's GitHub releases with a pinned public key (fail-closed signatures); a "Check for updates" tray item runs the Wails check/download/install flow; a newer signed release replaces the exe and restarts the app with no UAC prompt. Dev builds never update themselves.
- S2. Per-user install, keeping the full package. Owner accepted "instalación por usuario y la desinstalación de la 2.11 a mano" with "Okay lo que vamos a hacer es seguir este plan", and set the bar: "no hay duda de que necesitamos todo el paquete completo no puedo aceptar un instalador que no traiga todo".
  Acceptance: the NSIS installer runs with `RequestExecutionLevel user`, installs under `%LOCALAPPDATA%\Programs\`, writes its uninstall entry to `HKCU`, and still bundles the app exe and `MicrosoftEdgeWebview2Setup.exe` (the WebView2 step runs when WebView2 is missing). Installing and uninstalling show no UAC prompt.
- S3. "en las notas de feliz va a pedirse que el usuario borre la versión anterior incluso en el instalador debería también decirlo o sea no en el instalador en instalador sino me refiero en dónde va a estar publicado el instalador, en el github"
  Acceptance: the first per-user version's `CHANGELOG.md` section (copied verbatim into the GitHub release body by `release.yml`) tells the user to uninstall the previous Program Files version before installing.
- S4. After an in-app update, "Add or remove programs" shows the new version (the swap bypasses NSIS, so the app refreshes its `HKCU` uninstall entry).
- S5. Docs describe the new shape: `bridge-release` skill (`.claude` and `.agents` copies), `docs/architecture/contexts/desktop/overview.md`, release asset list.

Assumptions (owner may override):
- A1. Windows only. Linux `.deb` installs root-owned under `/usr/bin`, so the updater stays off on Linux.
- A2. Manual check only (tray item); no background `CheckInterval` polling, since it was not requested.
- A3. Signing private key custody (where the owner keeps it besides the CI secret) is the owner's call when T3 starts.

## Tasks

| ID | Specs | Route | Status | Commit / evidence |
|---|---|---|---|---|
| T1 | S2 | inline (no writer trigger) | done | L5, L6 |
| T2 | S1, S4 | inline (no writer trigger) | done | L7 |
| T3 | S1, S5 (skill) | inline; owner step: CI secret | done; secret pending (owner) | L8 |
| T4 | S3, S5 | inline | pending | |
| T5 | S1-S5 | delegated verifier (Risk items 2, 5) | pending | |

- T1. NSIS per-user scope: `WAILS_INSTALL_SCOPE "user"`, `InstallDir` under `$LOCALAPPDATA\Programs`, full package kept.
- T2. Go wiring in `internal/desktop`: `app.Updater.Init` (GitHub provider, public key, stamped version), tray "Check for updates", HKCU `DisplayVersion` refresh, Windows-only, disabled for dev builds; tests.
- T3. Release pipeline: publish the bare exe and its signed manifest/checksums; embed the public key; owner creates the signing secret.
- T4. `CHANGELOG.md` `## [Unreleased]` entry with the uninstall instruction; skill and architecture docs.
- T5. Independent verification: real per-user install, real end-to-end update against a signed test release, no UAC.

## Log

- L1 (2026-12-07) Original request: "Actualmente tenemos hecha la migración de wails a v3. En orden de este nueva versión quiero que investigues el updater de wails v3 para ver qué necesitamos."
- L2 (2026-12-07) Research: `pkg/updater` swaps the running exe in place with the app's own token (manifest `asInvoker`); `C:\Program Files\autoreas-bridge` grants `BUILTIN\Users:(RX)` only, so per-machine installs cannot self-update. The GitHub provider's `DefaultAssetMatcher` skips `-installer.` names (`providers/github/github.go:405`); today only the installer ships. `bridge.db` lives under `os.UserConfigDir()` and the Run key is HKCU and re-pointed at `os.Executable()` on startup, so moving the install dir loses no data.
- L3 (2026-12-07) Owner: "Hay que adaptarse al updater de wails." Migration path chosen: manual uninstall of 2.11 (option 2), no installer-driven migration, so no UAC anywhere in Bridge's own lifecycle.
- L4 (2026-12-07) Owner: "Okay lo que vamos a hacer es seguir este plan y en las notas de feliz va a pedirse que el usuario borre la versión anterior [...] en dónde va a estar publicado el instalador, en el github". Implementation authorized.
- L5 (2026-12-07) Mapping findings that change T2/T3: the GitHub provider only verifies a `ChecksumAsset` digest and never a signature, while `Config.PublicKey` makes signatures mandatory (`pkg/updater/config.go:34-43`), so signed updates use the `endpoint` provider reading a `wails3 updater manifest` `manifest.json` (ed25519ph, base64) published as a release asset and fetched from `https://github.com/Disble/autoreas-bridge/releases/latest/download/manifest.json`. The swap helper is the same exe relaunched with `WAILS_UPDATER_HELPER=1`, intercepted as the first statement of `application.New`; `main.go`'s cfclearance solver hook only reacts to its own args. `bridgeVersion` is `"dev"` in dev builds, which semver treats as lower than every release, so the updater must stay off when the stamp is not a release version. The tray is getlantern systray (`internal/tray`), not Wails.
- L6 (2026-12-07) T1 evidence: `project.nsi` defines `WAILS_INSTALL_SCOPE "user"` before including `wails_tools.nsh` and installs to `$LOCALAPPDATA\Programs\${INFO_PRODUCTNAME}`. `wails3 package` exit 0; the installer manifest reads `requestedExecutionLevel level="asInvoker"` (no UAC). Silent install `/S /D=<scratch>` exit 0: folder holds `autoreas-bridge.exe` + `uninstall.exe`; HKCU uninstall key `DisplayVersion 2.11.0`; the per-machine HKLM entry is untouched; user Start-menu and desktop shortcuts created. The WebView2 bootstrapper stays bundled (`wails.webview2runtime` unchanged, `File "MicrosoftEdgeWebview2Setup.exe"`). The uninstaller was NOT run on the owner's machine: under user scope its `RMDir /r "$AppData\${PRODUCT_EXECUTABLE}"` deletes the live WebView2 profile `%APPDATA%\autoreas-bridge.exe` (under machine scope that line hit `C:\ProgramData` and removed nothing). `bridge.db` (`%APPDATA%\Autoreas\data`) is not touched. Test install removed by hand (shortcuts checked by target, HKCU key, folder).
- L7 (2026-12-07) T2 evidence: signing keypair generated with `wails3 updater genkey`; private key at `%USERPROFILE%\.autoreas-bridge\updater\updater.key` (outside the repo, rotatable until the first release embeds the public key), public key committed as `internal/desktop/updater_public_key.pem`. RED observed: tray test failed on the missing `OnCheckUpdates` field, desktop tests on undefined `updatesEnabled`/`newUpdaterConfig`/`refreshUninstallDisplayVersion`. GREEN: `go test ./internal/desktop/ ./internal/tray/` ok; Linux `go vet -tags purego,gtk3` ok. `go mod tidy` added only `golang.org/x/mod v0.41.0 // indirect` (Wails updater semver); `go.sum` unchanged. Mutation (`ditto staged`, `-run Updat|Uninstall|Systray`): 0.90 (9/10) over the CORE file `app_updater.go` and the tray item; the survivor `app_updater.go:69:5` (`err != nil` → `false`) is equivalent because `uninstallEntry` reports `ok=false` on every error. Out of scope as INFRASTRUCTURE, verified at the real boundary by T5: `app_updater_wiring.go` (Wails `Init`/`CheckAndInstall` calls and diagnostic logging) and `app_updater_registry_windows.go` (registry adapter). Tray item label follows the tray's Spanish copy ("Abrir", "Salir"): "Buscar actualizaciones".
- L8 (2026-12-07) T3 evidence: `build-windows.yml` stages the installer plus `autoreas-bridge-<v>-windows-amd64.exe`, signs `dist/manifest.json` with secret `UPDATER_SIGNING_KEY` (tag build without it throws; artifact URLs use the immutable `releases/download/v<v>/` prefix) and runs `wails3 updater verify -publickey internal/desktop/updater_public_key.pem`; checksums now cover every staged file. `release.yml` passes the secret to the reusable workflow. Local rehearsal with the real key and the locally built exe: `manifest` exit 0 (platform `windows`, arch `amd64`, `ed25519ph`), `verify` exit 0 ("digest ok, signature ok"); `verify` with a freshly generated wrong key exit 1 ("ed25519ph signature did not verify"). `actionlint` exit 0 on both workflows. `bridge-release` skill 3.1.0 (both copies identical): asset list, update payload and signing-key sections, two new guard rows. Pending owner step: create the GitHub secret `UPDATER_SIGNING_KEY` from `%USERPROFILE%\.autoreas-bridge\updater\updater.key` and back the key up.
