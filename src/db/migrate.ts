import { applyMigrationsOnHandle, closeDefaultDb, getDbHandle } from './index';

async function main() {
  const handle = getDbHandle();
  console.log(`[Club Pro] Running migrations using ${handle.kind}...`);
  await applyMigrationsOnHandle(handle);
  console.log('[Club Pro] Schema and PostgreSQL RLS policies applied successfully.');
  await closeDefaultDb();
}

main().catch(async (err) => {
  console.error('[Club Pro] Migration failed:', err);
  await closeDefaultDb();
  process.exit(1);
});
