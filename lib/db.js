// Picks the storage backend: JSON files locally, Netlify Blobs when running as a Netlify Function.
module.exports = process.env.DB_BACKEND === 'blobs' ? require('./db-blobs') : require('./db-file');
