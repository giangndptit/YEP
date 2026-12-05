// Load <repo>/.env before any other module reads process.env (auth.js reads ADMIN_SECRET
// at import time, so this must be the first import in index.js). Variables already set in
// the shell win over the file.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(repoRoot, '.env'), quiet: true });
