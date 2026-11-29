import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getProtectedRouteRedirect,
  getSafeNextPath,
} from '../lib/auth/navigation.ts';

test('unauthenticated workspace redirects to login with the return path', () => {
  assert.equal(
    getProtectedRouteRedirect('/editor?docId=abc', false),
    '/login?next=%2Feditor%3FdocId%3Dabc'
  );
});

test('authenticated workspace does not redirect', () => {
  assert.equal(getProtectedRouteRedirect('/editor?docId=abc', true), null);
});

test('login route does not redirect to itself', () => {
  assert.equal(getProtectedRouteRedirect('/login', false), null);
});

test('safe next path preserves an internal workspace route', () => {
  assert.equal(getSafeNextPath('/editor?docId=abc#title'), '/editor?docId=abc#title');
});

test('safe next path falls back for an external URL', () => {
  assert.equal(getSafeNextPath('https://example.com/phishing'), '/dashboard');
});

test('safe next path falls back for a protocol-relative URL', () => {
  assert.equal(getSafeNextPath('//example.com/phishing'), '/dashboard');
});

test('safe next path prevents a login loop', () => {
  assert.equal(getSafeNextPath('/login?next=%2Feditor'), '/dashboard');
});

test('safe next path falls back when the parameter is missing', () => {
  assert.equal(getSafeNextPath(null), '/dashboard');
});
