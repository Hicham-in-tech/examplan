// ExamPlan — created by Hicham Boudouch.
import { UserError, update } from '@/lib/db';
import { handle } from '@/lib/http';
import { table, type Row } from '@/lib/schema';
import { validate } from '@/lib/validate';

export const PUT = (req: Request, ctx: { params: Promise<{ name: string }> }) => handle(async () => {
  const def = table((await ctx.params).name);
  if (!def) throw new UserError('Table inconnue', 404);
  const body = (await req.json()) as { rows: Row[]; version: string };
  if (!Array.isArray(body.rows)) throw new UserError('Données invalides');

  await update(body.version, (data) => {
    const rows = body.rows.map((r) => Object.fromEntries(def.columns.map((c) => {
      const v = String(r[c.key] ?? '').trim();
      return [c.key, c.type === 'int' && /^\d+$/.test(v) ? Number(v) : v];
    })) as Row);
    const tables = { ...data.tables, [def.name]: rows };
    // Only refuse problems introduced by this change.
    const before = new Set(validate(data.tables).map(strip));
    const fresh = validate(tables).filter((e) => !before.has(strip(e)));
    if (fresh.length) throw new UserError(fresh.slice(0, 5).join(' ; '));
    return { ...data, tables };
  });
  return { ok: true };
});

// Line numbers shift when a row is deleted, so compare messages without them.
const strip = (message: string) => message.replace(/, ligne \d+/, '');
