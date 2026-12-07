import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from './app.ts';
import { createDatabase, resolveDbPath } from './db.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const port = Number.parseInt(process.env.PORT ?? '3002', 10) || 3002;
const host = process.env.HOST ?? '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';
const distDir = path.resolve(projectRoot, 'dist');
const dbPath = resolveDbPath();

const db = createDatabase(dbPath);
const server = createAppServer({ db, distDir, isProd });

server.listen(port, host, () => {
  console.log(`Semester OS server listening on http://${host}:${port} (db: ${dbPath})`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down Semester OS...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors during shutdown
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
