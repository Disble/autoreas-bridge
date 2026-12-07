import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { BRIDGE_ERROR_CODES } from '../../../shared/query/bridge-error/bridge-error.constants';
import { findRepositoryFile } from '../../test-support/repository-file.test-support';
import { parseBridgeError, withBridgeErrors } from '../bridge-error.helpers';

/** `internal/apperr/error-codes.json`, the Go side's list of failure codes. */
const goErrorCodesPath = findRepositoryFile('internal/apperr/error-codes.json', import.meta.url);

/**
 * Builds the rejection a failed v3 binding call produces: an Error carrying the Go error text as
 * its message and, for a coded failure, the `MarshalError` JSON (already parsed by the runtime) as
 * its cause.
 * @param message The Go error text.
 * @param cause The parsed `MarshalError` payload, or nothing for an uncoded failure.
 * @returns The rejection value.
 */
function callError(message: string, cause?: unknown): Error {
  return cause === undefined ? new Error(message) : new Error(message, { cause });
}

describe('parseBridgeError', () => {
  it.each([
    ['a coded failure', callError('episodes is starting', { code: 'unavailable', message: 'episodes is starting' }), 'unavailable', 'episodes is starting'],
    ['another known code', callError('episodes: db closed', { code: 'failed_precondition', message: 'episodes: db closed' }), 'failed_precondition', 'episodes: db closed'],
    ['the cause message over the error text', callError('wrapped', { code: 'not_found', message: 'anime 7 not found' }), 'not_found', 'anime 7 not found'],
    ['an unknown code', callError('short and stout', { code: 'teapot', message: 'short and stout' }), 'internal', 'short and stout'],
    ['a cause without a string message', callError('gone', { code: 'not_found', message: 7 }), 'internal', 'gone'],
    ['a cause that is not an object', callError('plain text', 'unavailable'), 'internal', 'plain text'],
    ['a null cause', callError('plain text', null), 'internal', 'plain text'],
    ['an uncoded failure', callError('anime not found'), 'internal', 'anime not found'],
    ['a coded-looking message without a cause', callError('{"code":"unavailable","message":"x"}'), 'internal', '{"code":"unavailable","message":"x"}'],
    ['a Wails call timeout', callError('Call to GetReadiness timed out. Request ID: 4'), 'internal', 'Call to GetReadiness timed out. Request ID: 4'],
    ['a non-Error string rejection', '{"code":"unavailable","message":"x"}', 'internal', '{"code":"unavailable","message":"x"}'],
    ['an undefined rejection', undefined, 'internal', 'undefined'],
  ])('%s → %s', (_label, rejection, code, message) => {
    expect(parseBridgeError(rejection)).toMatchObject({ name: 'BridgeError', code, message });
  });

  it('keeps a value that already is a BridgeError', () => {
    const coded = parseBridgeError(callError('gone', { code: 'not_found', message: 'gone' }));

    expect(parseBridgeError(coded)).toBe(coded);
  });
});

describe('withBridgeErrors', () => {
  it('passes a resolved value through untouched', async () => {
    await expect(withBridgeErrors(Promise.resolve(['row']))).resolves.toEqual(['row']);
  });

  it('rejects with the parsed BridgeError', async () => {
    const rejection = Promise.reject(callError('day is empty', { code: 'invalid_argument', message: 'day is empty' }));

    await expect(withBridgeErrors(rejection)).rejects.toMatchObject({ code: 'invalid_argument', message: 'day is empty' });
  });
});

describe('failure-code parity', () => {
  it('matches internal/apperr/error-codes.json exactly', () => {
    const goCodes = (JSON.parse(readFileSync(goErrorCodesPath, 'utf8')) as { codes: string[] }).codes;

    expect([...BRIDGE_ERROR_CODES]).toEqual(goCodes);
  });
});
