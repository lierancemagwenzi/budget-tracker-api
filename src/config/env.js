// Loads api/.env into process.env, however the app is started (npm start, node src/server.js, pm2, systemd...).
// Must be the first import in any entry file, because other modules read process.env when they load.
// Variables already set in the real environment win over .env.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);
