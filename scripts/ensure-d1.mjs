// CI helper: make sure the remote D1 database exists, placed in Western Europe
// (closest D1 region to Georgia). It never deletes anything. Prints the id.
import { execSync } from 'node:child_process';

const NAME = 'qr-menu-weur';
const run = (cmd) => execSync(`npx wrangler ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const find = () => JSON.parse(run('d1 list --json')).find((d) => d.name === NAME);

let db = find();
if (!db) {
  console.error(`Creating D1 ${NAME} with --location weur`);
  run(`d1 create ${NAME} --location weur`);
  db = find();
}
if (!db) throw new Error(`D1 ${NAME} not found after create`);
process.stdout.write(db.uuid);
