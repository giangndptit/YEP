import './env.js'; // first: loads .env before auth.js reads ADMIN_SECRET
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 3000;
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(root, '../data');
const dist = path.resolve(root, '../client/dist');
const staticDir = fs.existsSync(dist) ? dist : undefined;

let app;
try {
  app = await createApp({ dataDir, staticDir });
} catch (err) {
  if (err.code !== 'YEP_CORRUPT_DATA') throw err;
  console.error(`\n${err.message}\n`);
  process.exit(1);
}
app.listen(port, '0.0.0.0', () => {
  console.log(`YEP lucky draw listening on http://0.0.0.0:${port} (data: ${dataDir})`);
});
