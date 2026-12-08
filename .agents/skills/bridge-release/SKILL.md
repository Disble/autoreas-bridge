---
name: bridge-release
description: "Trigger: release, version bump, semver, build the installer, regenerate NSIS, ship a new build, deploy, GitHub Actions release, tag a version. Bump the build/config.yml version and ship through CI or locally."
license: Apache-2.0
metadata:
  author: autoreas-bridge
  version: "3.1.0"
  scope: project
  updates: living
---

# Releasing autoreas-bridge

The version is declared in **one** place: `info.version` in `build/config.yml`
(`wails3 task version` prints it). Everything else is generated from it.

There are two ways to produce a build, and they share every precondition below.
Only the last step differs: who runs `wails3 package`, and where the artifact lands.

| Path | Runs the build | Artifact lands in | Use it for |
|---|---|---|---|
| **CI** (default) | GitHub Actions, on a pushed tag | a published GitHub Release | anything users install |
| **Local** | your machine | `build/bin/` | smoke-testing a build before tagging |

A local build is a rehearsal, not a release. It ships nothing and is never the
answer to "cut a release" on its own.

## Branch Model

`dev` carries development. `main` carries deployments. Adopted 2026-09-01.

- Work lands on `dev`. Never commit development directly to `main`.
- A release exists only after `dev` is merged into `main`.
- **Tag the commit on `main`**, never a `dev` commit. `release.yml`'s `guard`
  job refuses to build a tag that is not an ancestor of `main`, so a tag placed
  on `dev` fails the run instead of publishing a build from an unmerged state.

## Hard Rules

- **Every release updates `CHANGELOG.md`.** Promote `## [Unreleased]` to the new
  `## [X.Y.Z] — YYYY-MM-DD` heading and leave a fresh empty `## [Unreleased]`
  above it. Commit it with `build/config.yml` in the same commit — the version and the
  notes ship together or the release is a lie. CI enforces this: a tag whose
  version has no CHANGELOG section fails rather than publishing empty notes.
- **Write the changelog for the user, not the git log.** Entries say what changed
  for someone using the app, in the app's own vocabulary. `feat(download):
  partition solo download rail` is a commit subject; "Downloads now separates
  anime that are ready to download from those that are blocked" is a changelog
  entry. Never paste commit subjects.
- Group under Keep a Changelog headings — `Added`, `Changed`, `Deprecated`,
  `Removed`, `Fixed`, `Security` — plus `Internal` for changes with no
  user-visible effect. Omit headings with nothing under them.
- **Never hard-wrap a CHANGELOG entry. One bullet is one line, however long.**
  `release.yml` copies the section verbatim into the release body, and GitHub
  renders a release body with soft line breaks turned into `<br>` — unlike a
  `.md` file in the repo, where it joins them. So an 80-column wrap that is
  invisible in the file becomes a forced break every 80 characters on the
  release page: the text runs down the left half and leaves the right half
  empty. Measured on v1.9.0, which shipped that way and had to be re-edited.
  Long source lines are the cost; they render correctly in both places, which
  the wrapped form does not.
- **Call out wire changes explicitly.** REST/WS contracts have mobile consumers;
  a wire-affecting release says so under its heading, and a breaking one is a
  major bump announced in `docs/openapi.yaml`.
- **Corrections are patch releases.** Never re-cut, move, or force-push a tag
  that has already been published — anyone who downloaded it keeps a build that
  no longer matches the tag. Bump to the next patch instead.
- Never hand-edit `build/windows/nsis/wails_tools.nsh` or anything under
  `build/.generated/`. They are generated from `build/config.yml` by
  `wails3 task windows:assets` (every Windows build runs it) and are gitignored;
  edits are silently overwritten on the next build. Never run
  `wails3 update build-assets` against `build/` itself: it overwrites the
  hand-maintained `build/linux/**` and `project.nsi`.
- Never commit `build/bin/**`. It is gitignored — artifacts ship, they do not
  get versioned.
- Keep the declaration in the shape `  version: "X.Y.Z"` (two-space indent, double
  quotes) under `info:`. The Taskfile reads it with a line match; any other
  shape yields an empty version and `wails3 task version` fails, so the build
  stops. Absence is never a declared version — treat it as unset.
- Never `--no-verify`. The gate takes ~90s–300s; give `git commit` a timeout
  of at least 300000 ms. (A workflows-only or docs-only commit skips every job
  and finishes in well under a second — that is the glob working, not the gate
  being bypassed.)
- The tag format is `v` + the exact `info.version`, no suffix — `v1.7.0`,
  not `1.7.0` or `release-1.7.0`. This is a Go module repo, and `v`-prefixed
  semver is the only form Go tooling recognises.

## Decision Gates

| Change shipped | Bump |
|---|---|
| Bug fix, no contract or UX change | patch — `1.0.0` → `1.0.1` |
| New feature, backward compatible | minor — `1.0.1` → `1.1.0` |
| Breaking wire/DB/config change | major — `1.1.0` → `2.0.0` |

Wire contracts have mobile consumers: a breaking REST/WS change is major and
must also be announced in `docs/openapi.yaml`.

## Shared Preconditions

Do these once, on `dev`, regardless of which path ships the build.

1. Read the current version: `wails3 task version -s`. If it prints nothing or
   fails, the declaration is missing or malformed — fix it, never assume a default.
2. Review what actually shipped since the last release bump
   (`git log --oneline <last-release-sha>..HEAD`) and decide the bump from the
   Decision Gates above.
3. Set the new `info.version` in `build/config.yml`.
4. Update `CHANGELOG.md`: promote `## [Unreleased]` to `## [X.Y.Z] — YYYY-MM-DD`,
   add a fresh empty `## [Unreleased]` above it, and write the entries in user
   language under the Keep a Changelog headings.
5. Append the release rationale to `docs/learning-log.md` with
   `node scripts/log-lesson.mjs "..."` — never by hand.
6. Commit on `dev` as `chore(release): bump to X.Y.Z`.

## Path A — Ship through CI (default)

7. Merge `dev` into `main` and push `main`.
8. Tag the merge commit on `main`: `git tag vX.Y.Z`. Confirm it landed where you
   think with `git tag --points-at HEAD`.
9. Push the tag. That, and only that, starts a release:
   `git push origin refs/tags/vX.Y.Z`.
10. Watch the run: `gh run list --workflow Release --limit 1`. On success the
    release is published — not drafted — at
    `https://github.com/Disble/autoreas-bridge/releases/tag/vX.Y.Z`.

`wails_tools.nsh`, the file properties and the manifest are regenerated **on the
runner** from `build/config.yml`. They are gitignored, so neither a CI release
nor a local build leaves anything to commit besides the version bump itself.

### What CI publishes

- `autoreas-bridge-X.Y.Z-windows-amd64-installer.exe`
- `autoreas-bridge-X.Y.Z-windows-amd64.exe` — the in-app updater's payload (see below)
- `manifest.json` — the signed update manifest the installed app reads
- `autoreas-bridge-X.Y.Z-linux-amd64.tar.gz`
- `autoreas-bridge-X.Y.Z-linux-amd64.deb`
- `SHA256SUMS-windows-amd64.txt`, `SHA256SUMS-linux-amd64.txt`

The `.deb` was missing from this list until v1.12.0, where the published assets were read back
rather than assumed. `SHA256SUMS-linux-amd64.txt` covers both Linux artifacts, which is why it is
roughly twice the length of the Windows one — a useful readback check that the tarball and the
`.deb` were both hashed.

**The bare Windows `.exe` is the update payload, not a portable build.** Bridge
is an installed application — it registers auto-start, lives in the system tray,
and expects the installer's layout — so users install with the installer. The
installed app (Windows release builds only, `internal/desktop/app_updater.go`)
reads `https://github.com/Disble/autoreas-bridge/releases/latest/download/manifest.json`,
downloads the exe it names from this tag's download path, checks its ed25519
signature against the key embedded in the app
(`internal/desktop/updater_public_key.pem`) and swaps its own exe. That swap runs
unelevated, which is why the installer is per-user
(`%LOCALAPPDATA%\Programs\Autoreas Bridge`, `WAILS_INSTALL_SCOPE "user"` in
`project.nsi`) since the first per-user release; 2.11.0 and older installed under
Program Files and must be uninstalled by hand before installing a per-user build.

**The signing key.** `manifest.json` is signed in CI with the repository secret
`UPDATER_SIGNING_KEY`: the PEM private key `wails3 updater genkey` wrote, whose
public half is `internal/desktop/updater_public_key.pem`. The owner keeps the
private key outside the repository. Never commit it, never print it, and never
replace the public key casually: every installed copy accepts only signatures
from the key it shipped with, so a new key strands them until users reinstall.

### The guards CI runs, and what each one catches

Every one of these exists because its failure mode is **silent** — a green build
that ships something broken. Do not remove one to make a run pass.

| Guard | Catches |
|---|---|
| tag vs `wails3 task version` (`build/config.yml`) | a tag that disagrees with the declared version |
| `INFO_PRODUCTVERSION` readback from the regenerated `wails_tools.nsh`, `ProductVersion` read off the built exe and installer | an installer or exe built from a stale version define |
| `go list -f '{{.GoFiles}}' ./internal/tray` contains `systray_bindings_windows_cgo.go` | CGO off ⇒ the no-op tray vars stay, `Start()` still returns nil, the installer ships a dead tray |
| `go version -m` contains `-X <pkg>.bridgeVersion=X.Y.Z` and `-tags=production` | a Taskfile that stopped handing the declared version to the linker (it echoes the flag, it does not prove the symbol resolved) |
| `TestBridgeVersionIsStampable` with a probe `-X` | an unstamped build whose exported backups are labelled `dev` |
| tag build without `UPDATER_SIGNING_KEY` fails "Sign the update manifest" | a release whose `manifest.json` is missing, so no installed copy ever sees it |
| `wails3 updater verify -publickey internal/desktop/updater_public_key.pem` over the staged `dist/` | a secret that does not match the embedded key: every installed copy would reject the update |
| CHANGELOG section exists for the tag | a release with empty notes |
| tagged commit is on `main` | a release cut from unmerged `dev` |

Linux builds with `-tags production,gtk3`: Wails v3.1.0 defaults to GTK4 and
webkitgtk-6.0, and the `gtk3` tag selects GTK3 with `webkit2gtk-4.1`, so the
`.deb` keeps depending on `libgtk-3-0` and `libwebkit2gtk-4.1-0`.

## Path B — Build locally

Use this to smoke-test before tagging, or when you need an installer without
publishing one.

7. Build and package. Nothing is typed: the Taskfile reads the version from
   `build/config.yml` and derives the stamp's import path with `go list`:
   ```bash
   wails3 package    # build + NSIS installer; `wails3 build` builds only the exe
   ```
   The `bridgeVersion` stamp is not optional. `internal/desktop/app_backup.go`
   defaults it to `"dev"`, and every exported backup bundle carries it into the
   user-visible import preview. **Go ignores a `-X` whose symbol does not
   exist — exit 0, no warning** — so a stale path ships `"dev"` in silence, which
   is why `go list` derives it. Read the stamp back before trusting it:
   ```bash
   PKG=$(go list -f '{{.ImportPath}}' ./internal/desktop) || exit 1
   VERSION=$(wails3 task version -s | head -n 1)  # the CLI prints a footer after the value
   go build -ldflags "-X ${PKG}.bridgeVersion=${VERSION}" -o stamp-check.exe .
   go tool nm stamp-check.exe | rg -F "${PKG}.bridgeVersion.str"   # must print
   ```
   The `.str` symbol exists only when `-X` resolved. Neither obvious shortcut
   proves it: `go version -m` echoes back the `-ldflags` argument the build just
   passed (so it matches a binary that stamped nothing; it stays readable because
   the build skips `-trimpath`, and shows what the Taskfile handed over), and
   `go tool nm` on the shipped binary reports `no symbols` because the production
   flags include `-w -s`. See ADR-018.
8. Verify the regenerated define matches:
   `rg 'INFO_PRODUCTVERSION "' build/windows/nsis/wails_tools.nsh`.
9. Confirm the artifacts exist in `build/bin/`. A `wails3 dev` run writes
   `build/bin/autoreas-bridge-dev.exe` and leaves the production exe alone.
10. Verify the UI actually paints: `bun --cwd="frontend" run render:smoke`.
    **Launching the binary and seeing the process stay alive is NOT a smoke
    test** — 1.2.0 shipped a blank window behind a completely healthy Go startup
    log. See `.claude/skills/frontend-render-smoke/SKILL.md`.
    Then smoke-test what neither tests nor that check can reach (window/tray
    behavior, single-instance, installer flow). Report it as unverified if you
    cannot run it — never imply you did.

A local build leaves the tree clean (every generated file is gitignored), so
there is nothing to commit besides the version bump.

## Known Issues, Not Regressions

- **Wails v2 builds (up to 2.10.2) had blank Windows file properties on the
  `.exe`** (ProductName, ProductVersion, FileVersion, CompanyName all empty); the
  installer's were correct (1.8.0: `Autoreas Bridge` / `1.8.0` / `autoreas-bridge`).
  The v3 build embeds them from `build/config.yml` (first v3 build: `Autoreas
  Bridge` / `2.10.2` / `disble`) and CI reads `ProductVersion` back from both
  files. `-ldflags` never fixed it: that stamps a Go variable, not the Windows
  VERSIONINFO resource.
- **SmartScreen warns on every download**: *"isn't commonly downloaded"*. It is a
  reputation warning, not a detection. Both artifacts are unsigned
  (`Get-AuthenticodeSignature` ⇒ `NotSigned`), and the NSIS template ships the
  `signtool` hooks commented out in `build/windows/nsis/project.nsi`
  (`!uninstfinalize` / `!finalize`).
  An unsigned file's reputation is tied to its exact hash, so **every new patch
  warns again** — this will not fade with downloads. Only an Authenticode
  certificate removes it. A self-signed certificate does not help, and sigstore
  signatures are not consumed by SmartScreen. The published `SHA256SUMS` files
  are the mitigation in place.

## Agent Notes

- SSH push may fail from an agent shell (`Permission denied (publickey)`) while
  `gh` is authenticated. Push without changing the user's config using a
  one-shot helper:
  `git -c credential.helper='!gh auth git-credential' push https://github.com/Disble/autoreas-bridge.git <branch>`
- A **draft** release 404s on `gh api repos/OWNER/REPO/releases/tags/<tag>`;
  drafts are not addressable by tag. List `repos/OWNER/REPO/releases` instead.
  Releases publish directly now, so this only comes up if `draft` is re-enabled.
- Local tags are not pushed by any other workflow. Before this skill's Path A,
  the repo's tags were local-only.

## Output Contract

Report: the old and new version, the regenerated `INFO_PRODUCTVERSION`, the
changelog section written, the branch the tag sits on, the workflow run result
with each guard's output, the published release URL with its asset list, and
explicitly which runtime checks were smoke-tested versus left unverified.

## References

- `build/config.yml` — the single source of the version (`info.version`).
- `Taskfile.yml`, `build/windows/Taskfile.yml`, `build/linux/Taskfile.yml` — how
  the version and the production flags reach the build.
- `.github/workflows/release.yml` — tag trigger, branch guard, publish step.
- `.github/workflows/build-windows.yml` / `build-linux.yml` — the two builds.
- `build/windows/nsis/project.nsi` — the hand-maintained installer script (per-user scope).
- `internal/desktop/app_updater.go` — the in-app updater's version gate, manifest URL and key pin.
- `docs/learning-log.md` — why entries, including the blank-exe-metadata finding.
- `AGENTS.md` → "Pre-commit Gate" — gate contents and timing.
