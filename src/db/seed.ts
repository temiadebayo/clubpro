import { closeDefaultDb, getDbHandle } from './index';
import { seedDatabase } from './seed-data';

async function main() {
  const handle = getDbHandle();
  const res = await seedDatabase(handle);
  if (res.alreadySeeded) {
    console.log('[Club Pro] Database already seeded; skipping.');
  } else {
    console.log('[Club Pro] Seeded Ikeja Golf Club & Victoria Island Country Club successfully.');
  }
  await closeDefaultDb();
}

main().catch(async (err) => {
  console.error('[Club Pro] Seed failed:', err);
  await closeDefaultDb();
  process.exit(1);
});
