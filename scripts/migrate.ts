import { ensureDbReady, getDbBackendMode } from '../src/lib/db';

async function main() {
  console.log(`Running WF-13 database migrations on backend: ${getDbBackendMode()}`);
  await ensureDbReady();
  console.log('WF-13 database schema (32 tables + RLS) ready.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
