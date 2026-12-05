const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Block access to server/config/internal files while keeping all static web assets accessible
const BLOCKED_PREFIXES = [
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/node_modules',
  '/firestore.rules',
  '/Election.zip',
  '/.env'
];

app.use((req, res, next) => {
  const reqPath = req.path || '/';
  if (
    BLOCKED_PREFIXES.some(
      (prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`)
    )
  ) {
    return res.status(404).send('Not Found');
  }
  return next();
});

app.use(
  express.static(__dirname, {
    dotfiles: 'ignore',
    index: 'index.html',
    extensions: ['html']
  })
);

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`CivicVote static server running at http://${HOST}:${PORT}`);
});
