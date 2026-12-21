# Bun 1.5 native validation

Objective: migrate the lint and typecheck entrypoints to Bun 1.5 native `bun lint` / `bun check` while preserving existing enforcement, and compare performance against the current runners. Branch: `chore/bun-1.5-validation`. Strategy: ask-on-risk. Runner: Bun/Vitest.

## Specs

- **S1:** "En la ultiima version de bun 1.5, instalada, tenemos mejoras en - `bun lint` is an incredibly fast ESLint-compatible linter - `bun check` targets TypeScript 7.1. Quiero que migremos nuestro repo a estos comandos de bun y compares si tenemos mejoras."
- **S2:** https://bun.com/blog/bun-v1.5

## Tasks

| ID | Specs | Route | Status | Commit / evidence |
|---|---|---|---|---|
| T1 | S1 S2 | bounded writer, then independent verifier | in progress | Migrate lint and typecheck entrypoints and Bun pins; preserve existing enforcement; compare performance. Risk: item 5 (Bun runtime pins affect build and CI). Commit pending. |

## Log

- **L1 (original request, verbatim):** "En la ultiima version de bun 1.5, instalada, tenemos mejoras en - `bun lint` is an incredibly fast ESLint-compatible linter - `bun check` targets TypeScript 7.1. Quiero que migremos nuestro repo a estos comandos de bun y compares si tenemos mejoras."
- **L2 (URL, verbatim):** https://bun.com/blog/bun-v1.5
- **L3 (baseline measurement, 2026-11-14):** Observed before-change measurement on Windows with Bun 1.5.0 (target TS 7.1.2), three interleaved runs, medians 6345 ms ESLint 9.39.5 -> 630 ms native lint, and 10918 ms tsc 6.0.2 -> 443 ms native check; lint stdout matched byte-for-byte every round and both exit 1 with 2313 pre-existing errors (generated dist-layout plus six source test files); types pass both. Scoped decision: retain ESLint/config and TypeScript dependencies and dharness staged path; align Bun 1.5.0 pins; no unrelated modernization. Land no other files. Test-first exception: tracking-only markdown, verify existence/content and git status readback; no source/tests changed.
- **L4 (T1 writer evidence, corrected measurement date 2026-12-21 — L3's 2026-11-14 date was wrong):** Implemented `lint: "bun lint --no-script ."`, `typecheck: "bun check"`, `build: "bun run typecheck && vite build"` (confirmed `frontend/tsconfig.json` has `noEmit: true`; `validate` and Vite args unchanged), `packageManager` and the 3 workflow `BUN_VERSION` pins at `1.5.0`, and updated README/DEPLOYMENT/frontend eslint README with the measured comparison. Evidence (scratch C:/Users/User/AppData/Local/Temp/gpJAd3rQ/gak4MAG4/tmp.fA1spW3j31): scratch-only contract probe RED before edits (9/16, exit 1: stale scripts/packageManager/pins) and GREEN after (16/16, exit 0, including scratch `bun run lint`/`typecheck`/`validate` exit 0); `bun --cwd=frontend run typecheck` exit 0 ("No type errors in 1,347 files [3.27s]"); controlled TS2322 outside repo via `bun check` exit 1 (`src/bad.ts(1,14): error TS2322`); `bun --cwd=frontend run lint` exit 1 with stdout byte-identical to baseline `eslint.1.stdout` (303765 bytes, 2330 lines, 2313 errors — the known pre-existing failure) and stderr `Linted 1381 files [506.95ms]`; focused Vitest 3 files / 71 tests pass; `bun --cwd=frontend run build -- --outDir <new temp dir>` exit 0 (`bun check` 351.25 ms + Vite 8.3.5 2.95 s, `frontend/dist` unchanged). T1 stays in progress for the independent verifier and commit. Log-only clarification: the earlier writer attempt hit exhausted quota before touching files; scope stays native lint and check only — no `fmt` and no `bun test` (experimental bun test analysis is separate read-only parent work).
