import test from 'node:test';
import assert from 'node:assert/strict';
import { isFunctionsUnavailable, isRoomServiceUnavailable, functionsUnavailableError } from './roomBackend';

test('isFunctionsUnavailable detects a missing or unreachable Cloud Functions deployment', () => {
  // Codes emitted when the callable does not exist / cannot be reached
  assert.equal(isFunctionsUnavailable({ code: 'functions/not-found' }), true);
  assert.equal(isFunctionsUnavailable({ code: 'functions/internal' }), true);
  assert.equal(isFunctionsUnavailable({ code: 'functions/unavailable' }), true);
  assert.equal(isFunctionsUnavailable(new Error('Failed to fetch')), true);
  assert.equal(isFunctionsUnavailable(new Error('CORS request rejected')), true);
});

test('isFunctionsUnavailable does not swallow real application errors', () => {
  assert.equal(isFunctionsUnavailable({ code: 'functions/unauthenticated' }), false);
  assert.equal(isFunctionsUnavailable({ code: 'functions/invalid-argument' }), false);
  assert.equal(isFunctionsUnavailable({ code: 'functions/permission-denied' }), false);
  assert.equal(isFunctionsUnavailable({ code: 'functions/resource-exhausted' }), false);
});

test('functionsUnavailableError explains how to deploy and is recognisable', () => {
  const error = functionsUnavailableError();
  assert.equal(isRoomServiceUnavailable(error), true);
  assert.match(error.message, /firebase deploy --only functions,database/);
});

test('isRoomServiceUnavailable rejects unrelated errors', () => {
  assert.equal(isRoomServiceUnavailable(new Error('nope')), false);
  assert.equal(isRoomServiceUnavailable('nope'), false);
});
