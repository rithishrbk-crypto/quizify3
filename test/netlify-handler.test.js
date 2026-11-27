// Exercises the real Netlify handler with Lambda-style events and an in-memory Blobs fake.
// Run: node test/netlify-handler.test.js
process.env.SESSION_SECRET = 'test-secret-test-secret-123456';
process.env.DB_BACKEND = 'blobs';
const assert = require('assert');

function fakeStore() {
  const m = new Map(); let n = 0;
  const put = (k, v, o = {}) => {
    const cur = m.get(k);
    if (o.onlyIfNew && cur) return { modified: false };
    if (o.onlyIfMatch && (!cur || cur.etag !== o.onlyIfMatch)) return { modified: false };
    const etag = `"${++n}"`; m.set(k, { v, etag }); return { modified: true, etag };
  };
  return {
    async getWithMetadata(k) { const c = m.get(k); return c ? { data: c.v, etag: c.etag, metadata: {} } : null; },
    async get(k, o) { const c = m.get(k); return c ? (o && o.type === 'json' ? JSON.parse(c.v) : c.v) : null; },
    async set(k, v, o) { return put(k, v, o); },
    async setJSON(k, d, o) { return put(k, JSON.stringify(d), o); },
    async delete(k) { m.delete(k); },
  };
}
require('../lib/db-blobs').__setStore(fakeStore());
const { handler } = require('../netlify/functions/api');

let cookie = '';
async function call(method, path, body) {
  const res = await handler({
    httpMethod: method, path: '/.netlify/functions/api' + path, queryStringParameters: {},
    headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https', host: 'x.netlify.app', cookie },
    body: body ? JSON.stringify(body) : null, isBase64Encoded: false,
  }, {});
  const sc = (res.multiValueHeaders && res.multiValueHeaders['set-cookie']) || (res.headers['set-cookie'] ? [].concat(res.headers['set-cookie']) : []);
  if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; ');
  return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : {} };
}

(async () => {
  let r = await call('GET', '/api/dashboard'); assert.equal(r.status, 401);
  r = await call('POST', '/api/auth/register', { name: 'Net Lify', email: 'n@x.com', password: 'Passw0rd123', confirmPassword: 'Passw0rd123' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  r = await call('GET', '/api/dashboard'); assert.equal(r.status, 200); assert.equal(r.json.stats.totalQuizzes, 5);
  r = await call('POST', '/api/quizzes/css-fundamentals/start'); assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.json).includes('correctIndex'));
  const id = r.json.attemptId;
  r = await call('POST', `/api/attempts/${id}/submit`, { answers: { q1: 1, q2: 2 } }); assert.equal(r.status, 200);
  r = await call('POST', `/api/attempts/${id}/submit`, { answers: {} }); assert.equal(r.status, 409);
  r = await call('GET', `/api/attempts/${id}`); assert.equal(r.json.result.correct, 2);
  // concurrent registrations must both land (compare-and-set retry)
  const [a, b] = await Promise.all(['a@x.com', 'b@x.com'].map((e) => handler({ httpMethod: 'POST', path: '/.netlify/functions/api/api/auth/register', queryStringParameters: {}, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Par Allel', email: e, password: 'Passw0rd123', confirmPassword: 'Passw0rd123' }) }, {})));
  assert.equal(a.statusCode, 201); assert.equal(b.statusCode, 201);
  const users = await require('../lib/db').read('users'); assert.equal(users.length, 3);
  r = await call('POST', '/api/auth/logout'); cookie = '';
  r = await call('GET', '/api/dashboard'); assert.equal(r.status, 401);
  console.log('netlify handler: all checks passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
