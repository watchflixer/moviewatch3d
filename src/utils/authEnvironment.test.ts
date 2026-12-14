import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSignInUrl,
  describeSignInEnvironment,
  hasSignInRequest,
  INSTANT_POPUP_CLOSE_MS,
  isEmbeddedContext,
  isInstantPopupClose,
  requiredAuthDomains,
} from './authEnvironment';

function fakeWindow(options: { embedded: boolean; throws?: boolean }): Window {
  const top = {};
  if (options.throws) {
    return {
      get self() {
        return {};
      },
      get top() {
        throw new Error('Blocked a frame from accessing a cross-origin frame');
      },
    } as unknown as Window;
  }
  const self = options.embedded ? {} : top;
  return { self, top } as unknown as Window;
}

test('isEmbeddedContext detects a framed window', () => {
  assert.equal(isEmbeddedContext(fakeWindow({ embedded: true })), true);
  assert.equal(isEmbeddedContext(fakeWindow({ embedded: false })), false);
});

test('isEmbeddedContext treats cross-origin parent access as framed', () => {
  assert.equal(isEmbeddedContext(fakeWindow({ embedded: true, throws: true })), true);
});

test('isEmbeddedContext is safe on the server (no window)', () => {
  assert.equal(isEmbeddedContext(null), false);
});

test('describeSignInEnvironment flags embedded previews with a hint', () => {
  const embedded = describeSignInEnvironment(fakeWindow({ embedded: true }));
  assert.equal(embedded.isEmbedded, true);
  assert.equal(embedded.popupsUnreliable, true);
  assert.match(embedded.hint ?? '', /embedded preview/i);

  const standalone = describeSignInEnvironment(fakeWindow({ embedded: false }));
  assert.equal(standalone.hint, null);
});

test('isInstantPopupClose separates a blocked popup from a real cancellation', () => {
  assert.equal(isInstantPopupClose(1000, 1000 + INSTANT_POPUP_CLOSE_MS - 1), true);
  assert.equal(isInstantPopupClose(1000, 1000 + INSTANT_POPUP_CLOSE_MS), false);
  assert.equal(isInstantPopupClose(0, 8000), false);
});

test('buildSignInUrl adds the signin flag and strips the hash', () => {
  const url = new URL(buildSignInUrl('https://preview.example.dev/some/path?foo=bar#room/123'));
  assert.equal(url.searchParams.get('signin'), '1');
  assert.equal(url.searchParams.get('foo'), 'bar');
  assert.equal(url.hash, '');
});

test('buildSignInUrl falls back gracefully for non-absolute hrefs', () => {
  assert.match(buildSignInUrl('/app'), /\/app\?signin=1$/);
  assert.match(buildSignInUrl('/app?x=1'), /\/app\?x=1&signin=1$/);
});

test('hasSignInRequest only matches an explicit signin=1 flag', () => {
  assert.equal(hasSignInRequest('?signin=1'), true);
  assert.equal(hasSignInRequest('?a=1&signin=1'), true);
  assert.equal(hasSignInRequest('?signin=0'), false);
  assert.equal(hasSignInRequest(''), false);
});

test('requiredAuthDomains includes the live host plus known deploy domains', () => {
  const hosts = requiredAuthDomains('3000-abc.e2b.app');
  assert.ok(hosts.includes('3000-abc.e2b.app'));
  assert.ok(hosts.includes('watchflixer.github.io'));
});

test('requiredAuthDomains omits localhost and de-duplicates', () => {
  assert.deepEqual(requiredAuthDomains('localhost'), ['watchflixer.github.io']);
  const hosts = requiredAuthDomains('watchflixer.github.io');
  assert.deepEqual(hosts, ['watchflixer.github.io']);
});
