import { ESLint } from 'eslint';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** The frontend package, where `eslint.config.js` lives. */
const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** One ESLint on the repository's own config, shared by every case. */
const eslint = new ESLint({ cwd: frontendRoot });

/**
 * Lints a test body with the real config.
 *
 * @param code The test source.
 * @returns How many times the redundant-reset ban fired.
 */
async function countRedundantResets(code) {
  const [result] = await eslint.lintText(code, { filePath: path.join(frontendRoot, 'src', 'probe.test.ts') });
  return result.messages.filter(({ ruleId, message }) => ruleId === 'no-restricted-syntax' && message.startsWith('Redundant')).length;
}

// Pay the cold config load before any test budget starts, as eslint-icon-only-rule.test.mjs does.
await countRedundantResets('');

describe('redundant test reset ban', () => {
  it.each([
    ['cleanup passed to afterEach', 'afterEach(cleanup);'],
    ['a hook that only calls cleanup', 'afterEach(() => { cleanup(); });'],
    ['a hook whose expression is cleanup', 'afterEach(() => cleanup());'],
    ['clearAllMocks in afterEach', 'afterEach(() => { resetStore(); vi.clearAllMocks(); });'],
    ['clearAllMocks in beforeEach', 'beforeEach(() => { vi.clearAllMocks(); });'],
    ['mockClear in beforeEach', 'beforeEach(() => { toastMock.success.mockClear(); });'],
  ])('rejects %s', async (_name, code) => {
    await expect(countRedundantResets(code)).resolves.toBe(1);
  });

  it.each([
    ['cleanup that runs before the timers go back', 'afterEach(() => { cleanup(); vi.useRealTimers(); });'],
    ['cleanup in the middle of a test', "it('remounts', () => { cleanup(); });"],
    ['mockClear in the middle of a test', "it('saves again', () => { save.mockClear(); });"],
    ['restoreAllMocks', 'afterEach(() => { vi.restoreAllMocks(); });'],
  ])('allows %s', async (_name, code) => {
    await expect(countRedundantResets(code)).resolves.toBe(0);
  });
});
