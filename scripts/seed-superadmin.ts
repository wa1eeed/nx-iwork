// Bootstrap the platform owner (SUPER_ADMIN) account.
//
//   SUPER_ADMIN_EMAIL=you@example.com SUPER_ADMIN_PASSWORD=… npx tsx scripts/seed-superadmin.ts
//
// Idempotent: upserts the account by email, sets a bcrypt-hashed password, and
// assigns the SUPER_ADMIN role so the account can open /admin and manage
// providers/pricing. The password is read from env (never hardcoded, never
// logged). Complements the SUPER_ADMIN_EMAILS allowlist in lib/auth.ts.

import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';

async function main() {
  const email = (process.env.SUPER_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD ?? '';
  if (!email || !password) {
    console.error('Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in the environment.');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 10);
  const user = await db.user.upsert({
    where: { email },
    update: { role: 'SUPER_ADMIN', password: hash },
    create: {
      email,
      name: 'Platform Owner',
      password: hash,
      role: 'SUPER_ADMIN',
    },
    select: { id: true, email: true, role: true },
  });
  console.log(`✅ Super-admin ready: ${user.email} (role=${user.role}). Open /admin.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
