import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

export const OWNER = { email: 'owner@example.test', password: 'e2e-password-123' };

/** Fresh seed and a known owner before every run, so the suite can be re-run against a live dev server. */
export default function setup() {
  mkdirSync('.wrangler', { recursive: true });
  const sql = execSync(`node scripts/create-owner.mjs ${OWNER.email} ${OWNER.password} erdinger-batumi Owner`).toString()
    + '\nDELETE FROM login_attempts;\n';
  writeFileSync('.wrangler/e2e-owner.sql', sql);
  execSync('node scripts/build-seed.mjs && npx wrangler d1 execute DB --local --file=seed/seed.sql && npx wrangler d1 execute DB --local --file=.wrangler/e2e-owner.sql', { stdio: 'inherit' });
}
