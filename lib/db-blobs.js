// Same interface as db-file.js, backed by Netlify Blobs (JSON documents, one per collection).
// Writes use optimistic concurrency (ETag compare-and-set) so parallel function instances
// can never overwrite each other: a conflicting write is retried against fresh data.
const { HttpError } = require('./http');

const defaults = {
  users: () => [],
  attempts: () => [],
  quizzes: () => require('./seed')(),
};

let store = null;
const getStore = () => {
  if (!store) store = require('@netlify/blobs').getStore({ name: 'quizify', consistency: 'strong' });
  return store;
};
exports.getStore = getStore;
exports.__setStore = (s) => { store = s; }; // used by tests

async function load(name) {
  const entry = await getStore().getWithMetadata(name, { type: 'text', consistency: 'strong' });
  if (!entry) return { data: null, etag: null };
  try {
    const data = JSON.parse(entry.data);
    if (!Array.isArray(data)) throw new Error('Expected a JSON array');
    return { data, etag: entry.etag };
  } catch (err) {
    // Keep the unreadable document for manual recovery, then start from defaults.
    await getStore().set(`${name}.corrupt-${Date.now()}`, entry.data);
    console.error(`[db] ${name} was unreadable (${err.message}). Backed up and recreated.`);
    return { data: null, etag: entry.etag };
  }
}

async function update(name, fn) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, etag } = await load(name);
    const working = data || defaults[name]();
    const result = await fn(working); // may throw: nothing is written then
    const res = await getStore().setJSON(name, working, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (res.modified) return result;
    await new Promise((r) => setTimeout(r, 30 + Math.random() * 90)); // someone else wrote first: retry
  }
  throw new HttpError(503, 'The server is busy. Please try again.');
}

async function read(name) {
  const { data } = await load(name);
  if (data) return data;
  await update(name, () => {}); // first run (or recovery): write the defaults
  return (await load(name)).data || defaults[name]();
}

exports.init = async () => { for (const name of Object.keys(defaults)) await read(name); };
exports.read = read;
exports.update = update;
