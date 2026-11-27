// express-session store on Netlify Blobs, so logins survive across function invocations.
const session = require('express-session');
const { getStore } = require('./db-blobs');

const key = (sid) => `sess-${sid}`;

class BlobSessionStore extends session.Store {
  get(sid, cb) {
    getStore().get(key(sid), { type: 'json', consistency: 'strong' }).then((v) => {
      if (!v) return cb(null, null);
      if (v.expires && v.expires < Date.now()) {
        getStore().delete(key(sid)).catch(() => {});
        return cb(null, null);
      }
      cb(null, v.session);
    }).catch(cb);
  }
  set(sid, sess, cb) {
    const expires = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 2 * 3600 * 1000;
    getStore().setJSON(key(sid), { session: sess, expires }).then(() => cb && cb(), (e) => cb && cb(e));
  }
  destroy(sid, cb) {
    getStore().delete(key(sid)).then(() => cb && cb(), (e) => cb && cb(e));
  }
}
module.exports = BlobSessionStore;
