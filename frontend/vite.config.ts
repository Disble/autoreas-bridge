import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {configDefaults} from 'vitest/config'
// dharness:coverage-tiers-import begin — rewritten by `dharness sync`; edits here are lost.
import { fileURLToPath } from "node:url";
import { withCoverageTiers } from "../.dharness/coverage-tiers.mjs";
// dharness:coverage-tiers-import end

// https://vitejs.dev/config/
// dharness:coverage-tiers-export begin — rewritten by `dharness sync`; edits here are lost.
export default withCoverageTiers(
// dharness:coverage-tiers-input begin — the exported value below is dharness's input and is copied verbatim; the regions around it are rewritten by `dharness sync`.
defineConfig(
  /**
   * Builds the Vite config per mode: test runs skip the Tailwind plugin and
   * pre-bundle heavy UI dependencies so test-file imports stay fast.
   */
  ({mode}) => {
    // Suites that only exercise pure helpers, contracts and stores. Building a
    // jsdom document for them costs ~700ms each and buys nothing, so they run
    // in the `node` project and the `dom` project excludes exactly this list.
    // Anything importing a component, a hook, or a browser global belongs in
    // the `dom` project — `src/infrastructure/**` stays out of these globs on
    // purpose because its helper suites touch `window`. A misfiled suite fails
    // loudly with `document is not defined`; move it out of these globs then.
    // A DOM-free suite whose name fits no family below opts in by its name:
    // `*.node.test.ts(x)`, anywhere under `src/`.
    const nodeTestInclude = [
      'src/**/__tests__/*.node.test.{ts,tsx}',
      'src/features/**/__tests__/*.helpers.test.ts',
      'src/shared/**/__tests__/*.helpers.test.ts',
      'src/shared/store/**/__tests__/*.test.ts',
      'src/shared/constants/__tests__/*.test.ts',
      'src/shared/contracts/__tests__/*.test.ts',
      'scripts/__tests__/*.test.mjs'
    ]

    return {
      // Tailwind generates CSS the tests never consume; keep it out of test runs.
      plugins: mode === 'test' ? [react()] : [tailwindcss(), react()],
      test: {
        environment: 'jsdom',
        forbidOnly: true,
        // Tests never talk to a Wails host, so the runtime package resolves to the stand-in in
        // src/test/wails-runtime.stub.ts. Importing the bare `@wailsio/runtime` in the jsdom project
        // fails anyway: Vitest appends a `&v=` hash to the externalized path and Node cannot load it.
        alias: {
          '@wailsio/runtime': fileURLToPath(new URL('./src/test/wails-runtime.stub.ts', import.meta.url))
        },
        // Bounded file parallelism. This was `fileParallelism: false` because
        // the old pre-commit gate ran 14 jobs at once and left vitest no CPU to
        // spare. That gate now bounds every tool (see the concurrency budget in
        // lefthook.yml), so the suite gets a budget of its own back.
        //
        // Measured on the reference machine (i7-12700K, 12c/20t), 171 files /
        // 1450 tests green throughout: 186s sequential, 48s at 4 workers, 31s
        // at 8, 28s at 12. Eight looked like the knee — 12 bought 3s while
        // pushing cumulative environment cost from 111s to 154s.
        //
        // That benchmark ran vitest ALONE, which is not how the gate runs it.
        // `lefthook.yml` puts `frontend-heavy` beside `go-heavy` and
        // `dharness`, so eight workers land on top of four Go threads plus
        // react-doctor. Re-measured 2026-08-24 at 211 files / 1767 tests: the
        // suite still passes standalone at 8, but inside the gate four
        // integration tests starve past Vitest's 5s per-test budget and fail —
        // two in AnimeEditorWorkspace, one in the episode editor, one in the
        // notification table. At 4 workers the gate is green: 58.66s
        // standalone, 66s inside the hook. The ~17s the cap costs when vitest
        // runs alone is what buys a gate that does not fail on contention, and
        // it restores the value CLAUDE.md documented all along.
        //
        // Keep `maxWorkers` pinned: unbounded workers
        // reintroduce exactly the desktop starvation the cap exists to prevent.
        // `isolate: false` was measured and REJECTED: the suite fails without
        // per-file isolation, so that speedup is not available here.
        //
        // Lowered 4 -> 2 after the release 2.1.1 coverage failures; see
        // docs/reports/2026-10-18-pre-commit-resource-contention.md for evidence.
        // The exact coverage gate now passes all 391 files / 3,879 tests in
        // 298.18 s, without changing isolation, timeout or coverage policy.
        // One inherited bound covers both node and dom projects below.
        fileParallelism: true,
        maxWorkers: 2,
        // Recycles a `vmThreads` worker (the dom project) once it holds this much memory: Node never
        // frees the modules of a finished file. Measured 2026-12-23 with the coverage gate: 1GB took
        // 131 s and peaked at 3.3 GB; the default (half the machine) took 157 s and 5.7 GB.
        vmMemoryLimit: '1GB',
        projects: [
          {
            extends: true,
            test: {
              name: 'node',
              // `vm*` pools break the ESLint-driven suites here (`Invalid URL`).
              pool: 'threads',
              environment: 'node',
              include: nodeTestInclude
            }
          },
          {
            extends: true,
            test: {
              name: 'dom',
              // Sets jsdom up once per worker and still gives every file a fresh window. `forks`
              // builds one per file, which took the coverage gate from 131 s to 230 s.
              pool: 'vmThreads',
              environment: 'jsdom',
              // Only DOM suites load the Testing Library setup. Set at the root,
              // `extends: true` would hand it to the node project too, which
              // spent 18.6s of setup on it to run 3s of pure tests.
              setupFiles: './src/test/setup.ts',
              // Setting `exclude` replaces Vitest's defaults, so keep them.
              exclude: [
                ...configDefaults.exclude,
                '**/.stryker-*/**',
                ...nodeTestInclude
              ]
            }
          }
        ],
        server: {
          deps: {
            // Process react-aria-components through the Vite pipeline instead
            // of native Node ESM so its namespace stays spyable (vi.spyOn).
            inline: ['react-aria-components']
          }
        },
        deps: {
          optimizer: {
            client: {
              enabled: true,
              // Bundle deep-import-tree UI libraries once instead of paying
              // their module graph on every test file import. Two constraints:
              // optimized packages cannot be partially mocked (importOriginal
              // cannot re-import the bundle) nor namespace-spied (frozen ESM
              // namespace), so react-router and react-aria-components — which
              // tests stub via vi.spyOn — must stay out of this list.
              include: ['@heroui/react', '@iconify/react', '@nivo/bar']
            }
          }
        }
      }
    }
  }
)
// dharness:coverage-tiers-input end
, { repositoryRoot: fileURLToPath(new URL("..", import.meta.url)), sourceRoot: "frontend" });
// dharness:coverage-tiers-export end

