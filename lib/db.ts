// ExamPlan — created by Hicham Boudouch.
// File access: read, atomic write, automatic backups. Server only.
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { buildWorkbook, parseWorkbook } from './workbook.ts';
import type { Data } from './schema.ts';

// $EXAMPLAN_DB, else ./ExamPlan.xlsx (a cloned repository), else ../ExamPlan.xlsx (the original pack layout).
export const DB_PATH = path.resolve(
  /*turbopackIgnore: true*/ process.env.EXAMPLAN_DB
    ?? (existsSync(path.join(process.cwd(), 'ExamPlan.xlsx')) ? path.join(process.cwd(), 'ExamPlan.xlsx') : path.join(process.cwd(), '..', 'ExamPlan.xlsx')),
);
const BACKUP_DIR = path.join(path.dirname(DB_PATH), 'backup');
const KEEP = 30;

export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export async function load(): Promise<{ data: Data; version: string }> {
  let stat, buffer;
  try {
    stat = await fs.stat(DB_PATH);
    buffer = await fs.readFile(DB_PATH);
  } catch {
    throw new UserError(`Base de données introuvable ou illisible : ${DB_PATH}`, 500);
  }
  const { data, problems } = await parseWorkbook(buffer);
  if (problems.length) throw new UserError(`Classeur non conforme — ${problems.join(' ; ')}`, 500);
  return { data, version: String(stat.mtimeMs) };
}

async function backup() {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.copyFile(DB_PATH, path.join(BACKUP_DIR, `auto-${stamp}.xlsx`));
  const old = (await fs.readdir(BACKUP_DIR)).filter((f) => f.startsWith('auto-')).sort().slice(0, -KEEP);
  await Promise.all(old.map((f) => fs.unlink(path.join(BACKUP_DIR, f))));
}

async function save(data: Data) {
  const buffer = await buildWorkbook(data);
  await backup();
  const tmp = `${DB_PATH}.tmp`;
  await fs.writeFile(tmp, buffer);
  try {
    await fs.rename(tmp, DB_PATH);
  } catch {
    await fs.rm(tmp, { force: true });
    throw new UserError('Impossible d’écrire le fichier Excel. Fermez ExamPlan.xlsx dans Excel puis réessayez.', 423);
  }
}

// Writes are serialised so two requests cannot overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

export function update(version: string | undefined, change: (data: Data) => Data | Promise<Data>) {
  const run = queue.then(async () => {
    const current = await load();
    if (version && version !== current.version)
      throw new UserError('Le fichier Excel a changé entre-temps. La page a été rechargée : recommencez.', 409);
    await save(await change(current.data));
  });
  queue = run.catch(() => {});
  return run;
}
