import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAuthError } from './authErrors';

test('describeAuthError detects a blocked popup as an environment issue', () => {
  const info = describeAuthError({ code: 'auth/popup-blocked' });
  assert.equal(info.kind, 'popup-blocked');
  assert.equal(info.isEnvironmentIssue, true);
  assert.match(info.message, /pop-ups/i);
});

test('describeAuthError treats a user-cancelled popup as cancelled, not broken', () => {
  const info = describeAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(info.kind, 'cancelled');
  assert.equal(info.isEnvironmentIssue, false);
});

test('describeAuthError flags disabled providers and unauthorized domains', () => {
  assert.equal(describeAuthError({ code: 'auth/operation-not-allowed' }).kind, 'provider-disabled');
  assert.equal(describeAuthError({ code: 'auth/unauthorized-domain' }).kind, 'unauthorized-domain');
});

test('describeAuthError classifies network failures so guest fallback can be offered', () => {
  assert.equal(describeAuthError({ code: 'auth/network-request-failed' }).kind, 'network');
});

test('describeAuthError falls back to the raw code for unknown errors', () => {
  const info = describeAuthError('auth/some-new-error');
  assert.equal(info.kind, 'unknown');
  assert.match(info.message, /some-new-error/);
  assert.ok(describeAuthError(undefined).message.length > 0);
});
