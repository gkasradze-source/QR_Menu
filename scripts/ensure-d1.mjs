// CI helper: make sure the remote D1 database "qr-menu" exists, close to Georgia.
// If it exists but is still empty (no tables) and was placed outside Europe,
// it is deleted and recreated with the Western Europe hint. A database with any
// table is never touched. Prints the database id on stdout.
import { execSync } from 'node:child_process';

const NAME = 'qr-menu';
const LOCATION = 'weur';
const EU = /^(WEUR|EEUR)$/i;

const run = (cmd) => execSync(`npx wrangler ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const find = () => JSON.parse(run('d1 list --json')).find((d) => d.name === NAME);

let db = find();
if (db) {
  let info = db;
  try { info = { ...db, ...JSON.parse(run(`d1 info ${NAME} --json`)) }; } catch { console.error('d1 info failed, keeping the database as it is'); }
  const region = info.running_in_region ?? '';
  const tables = Number(info.num_tables ?? -1);
  console.error(`D1 ${NAME}: region ${region || 'unknown'}, ${tables} tables`);
  if (tables === 0 && region && !EU.test(region)) {
    console.error(`Empty and outside Europe, recreating with --location ${LOCATION}`);
    run(`d1 delete ${NAME} --skip-confirmation`);
    db = undefined;
  }
}
if (!db) {
  run(`d1 create ${NAME} --location ${LOCATION}`);
  db = find();
}
if (!db) throw new Error(`D1 ${NAME} not found after create`);
process.stdout.write(db.uuid);
