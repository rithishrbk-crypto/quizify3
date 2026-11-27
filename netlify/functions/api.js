process.env.DB_BACKEND = 'blobs'; // must be set before the app loads
const serverless = require('serverless-http');
const { connectLambda } = require('@netlify/blobs');
const { app } = require('../../app');

const handle = serverless(app);
const PREFIX = /^\/\.netlify\/functions\/api/;

exports.handler = async (event, context) => {
  if (event.blobs) connectLambda(event); // gives Netlify Blobs its site credentials
  event.path = event.path.replace(PREFIX, '') || '/';
  return handle(event, context);
};
