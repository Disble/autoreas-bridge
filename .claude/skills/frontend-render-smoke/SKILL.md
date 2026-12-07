---
name: frontend-render-smoke
description: "Debug a blank or non-rendering Wails window, and verify the production frontend bundle actually paints. Use when the built app opens to an empty window, when a change could stop the UI mounting, when adding a route, or before claiming a build works. Keywords: blank window, white screen, empty window, does not render, WebView2, headless Edge, dump-dom, render smoke, wails3 build, smoke test."
metadata:
  author: autoreas-bridge
  version: "1.2.0"
---

# Debugging a blank Wails window

A Wails app can pass every check in this repo and still open to an empty window.
Release 1.2.0 did: `tsc` clean, 1498 tests green, gate green, installer built —
blank app.

**The reason is structural.** Every frontend check runs *source* through Vite in
jsdom. Nothing executes the *minified bundle* that gets embedded into the binary,
and nothing renders in a real browser engine.

## Rule zero

**"The process is alive" is not "the app works."**

A Wails binary logs a full, healthy Go startup — bindings, event bus, HTTP server
— with a completely blank WebView. `tasklist` showing the process, and
`[WebView2] Environment created successfully` in the log, prove nothing about
whether anything painted. Never report a launch as a smoke test.

Note also that `BackgroundColour` in `internal/desktop/options.go` (currently `RGB(27, 38, 54)`) is
what a blank window shows. A dark window is **not** evidence that CSS loaded — it
is the Wails window colour with nothing on top of it.

## The technique

Edge is the same Chromium engine WebView2 runs, and it can render headlessly and
print the resulting DOM.

```bash
cd frontend && bun x vite build            # build the real artifact
# serve dist on a port with SPA fallback (any static server)
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --headless=new --disable-gpu --no-sandbox \
  --virtual-time-budget=10000 \
  --user-data-dir=<temp-dir> \
  --dump-dom http://127.0.0.1:<port>/ > dom.html
```

If `<div id="root">` in `dom.html` still holds the Airis splash (`id="airis-splash"`)
or is empty, React never mounted: that is the broken window, reproduced in a
terminal. Console and network errors arrive on stderr.

`frontend/scripts/render-smoke.mjs` automates exactly this and runs in ~4s. Use
it first:

```bash
bun --cwd="frontend" run render:smoke
```

## Dead ends — each verified, do not retry

| Approach | Why it fails |
|---|---|
| `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` | Wails v2 overrode it and no CDP port opened; not re-measured on v3. |
| `application.Options{Windows: {AdditionalBrowserArgs: ...}}` | Exists in Wails v3, but it is compiled into the app: a debugging port would ship in the binary, and the smoke must not need an app build. |
| jsdom against `dist/` | jsdom 29 removed `ResourceLoader`, cannot execute `<script type="module">`, and lacks `ResizeObserver`/`getAnimations`. It throws for reasons a real browser never would. |
| `wails3 build DEV=true` (devtools are on in builds without the `production` tag) | Works, but needs a human to right-click → Inspect. Not automatable. |
| `wails3 dev` log | Frontend console errors do **not** reach stdout. The `WebView2Process failed with kind 1/4/6` lines are the *teardown* sequence when the process is killed — check the timestamp before treating them as a crash. |

## Reading a failure

**The splash is still showing** (or `#root` is empty). A module-level throw, or a
render throw with no error boundary above the routes. `index.html` paints the
Airis splash inside `#root` and React's first render replaces it
(`docs/design/airis/splash-screen.md`), so a bundle that never mounts shows Airis
running forever rather than a blank window.

Note: `App.tsx` imports every route eagerly. A module-level throw in **any**
route blanks the **whole** app, not just that route — verified by breaking
`DownloadsRoute.tsx` and watching `/` go blank too. So a blank window does not
tell you which route is at fault.

**`#root` has content but a marker is missing.** The shell mounted and one route
did not render its own content. Check `ROUTE_MARKERS` in the script.

## Routing gotcha

`src/main.tsx` uses **`HashRouter`**, so routes live after the `#`
(`/#/downloads`, not `/downloads`). Requesting `/downloads` serves `index.html`
with an empty hash and renders the *default* route — a check that looks like it
covers Downloads while never leaving Today.

## What the gate does and does not cover

`frontend-render-smoke` in `lefthook.yml` (frontend-heavy lane) runs on every
commit touching `frontend/**` or `lefthook.yml`.

- [x] The production bundle mounts React
- [x] The app shell and its navigation render
- [x] `/#/downloads` renders its own content
- [ ] **Not covered:** any route without an entry in `ROUTE_MARKERS`
- [ ] **Not covered:** anything requiring a Wails host — there is none in headless
      Edge (`window._wails.environment` is never injected, so `hasWailsHost()` is
      false and the adapters take their explicit fallbacks), so panels that need
      live backend data degrade to their empty/error states. That is by design; the check is "does it paint",
      not "does it have data".
- [ ] **Not covered:** WebView2-runtime-specific failures (e.g. security software
      injecting unsigned DLLs, which Wails exposes
      `WebviewDisableRendererCodeIntegrity` for). Edge and WebView2 share an
      engine, not an environment.

**Adding a route to this repo does not add it to this gate.** Add it to
`ROUTE_MARKERS` deliberately.

## When you change the gate

Break the app on purpose and watch it go red before trusting it:

```bash
printf '\nthrow new Error("deliberate break");\n' >> frontend/src/App.tsx
bun --cwd="frontend" run render:smoke   # must fail with "the splash is still showing"
git checkout -- frontend/src/App.tsx
```

A gate nobody has seen fail is not a gate.
