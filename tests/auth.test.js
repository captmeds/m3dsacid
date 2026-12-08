import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../deploy/auth.js';

const origin = 'https://acid.m3dsai.com';
const env = {
  GOOGLE_CLIENT_ID: 'fixture-client',
  GOOGLE_CLIENT_SECRET: 'fixture-secret',
  SESSION_SECRET: 'fixture-session-secret-at-least-32-characters',
  CRM_API_KEY: 'fixture-crm',
  CRM_BUSINESS_ID: 'fixture-workspace',
  AUTH_REQUIRED: '1',
};
const route = (path, bindings = env, options) => worker.fetch(new Request(origin + path, options), bindings);

test('hosted auth fails closed when credentials are missing but serves public notices', async () => {
  const missing = {AUTH_REQUIRED: '1', ASSETS: {fetch: async () => new Response('Attribution notice')}};
  assert.equal((await route('/', missing)).status, 503);
  assert.equal((await route('/index.html', missing)).status, 503);
  assert.equal((await route('/auth/google', missing)).status, 503);
  assert.equal(await (await route('/NOTICE', missing)).text(), 'Attribution notice');
});

test('Google registration rejects invalid state and unverified emails, then records verified signups', async t => {
  const start = await route('/auth/google');
  const location = new URL(start.headers.get('location'));
  assert.equal(start.status, 303);
  assert.equal(location.origin, 'https://accounts.google.com');
  assert.equal(location.searchParams.get('redirect_uri'), origin + '/auth/google/callback');
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(location.searchParams.get('scope'), 'openid email');

  const cookie = start.headers.get('set-cookie').split(';')[0];
  const callback = '/auth/google/callback?code=fixture&state=';
  const state = location.searchParams.get('state');
  let verified = false;
  let alreadyRecorded = false;
  let crmCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal(options.body.get('code_verifier').length, 64);
      return Response.json({access_token: 'fixture-token'});
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      assert.equal(options.headers.Authorization, 'Bearer fixture-token');
      return Response.json({sub: 'fixture-subject', email: 'Artist@Example.test', email_verified: verified});
    }
    assert.equal(url, 'https://wa.m3dsai.com/platform/api/businesses/fixture-workspace/contacts');
    assert.deepEqual(JSON.parse(options.body), {
      channel: 'email', address: 'artist@example.test', email: 'artist@example.test',
      source: 'm3dsacid', acquisitionSource: 'Website', tags: ['m3dsacid'],
    });
    crmCalls++;
    return alreadyRecorded
      ? Response.json({error: {code: 'conflict'}}, {status: 409})
      : Response.json({data: {id: 'fixture-contact'}}, {status: 201});
  });

  const options = {headers: {Cookie: cookie}};
  assert.equal((await route(callback + 'mismatch', env, options)).status, 400);
  assert.equal((await route(callback + state, env, options)).status, 400);
  assert.equal(crmCalls, 0);

  verified = true;
  const signedIn = await route(callback + state, env, options);
  assert.equal(signedIn.status, 303);
  assert.match(signedIn.headers.get('set-cookie'), /__Host-acid_session=fixture-subject\./);
  alreadyRecorded = true;
  assert.equal((await route(callback + state, env, options)).status, 303);
  assert.equal(crmCalls, 2);
});
