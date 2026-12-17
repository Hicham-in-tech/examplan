// ExamPlan — created by Hicham Boudouch.
import { UserError, update } from '@/lib/db';
import { generate } from '@/lib/engine';
import { handle } from '@/lib/http';
import { validate } from '@/lib/validate';

export const POST = (req: Request) => handle(async () => {
  const { version, sizes } = (await req.json()) as { version: string; sizes: Record<string, number> };
  for (const [id, n] of Object.entries(sizes ?? {}))
    if (!Number.isInteger(n) || n < 1 || n > 2000) throw new UserError(`${id} : effectif invalide`);
  await update(version, (data) => {
    const tables = { ...data.tables, Modules: data.tables.Modules.map((m) => ({ ...m, Effectif: sizes[String(m.ID)] ?? m.Effectif })) };
    const errors = validate(tables);
    if (errors.length) throw new UserError(`Corrigez les données : ${errors.slice(0, 5).join(' ; ')}`);
    return { tables, ...generate(tables) };
  });
  return { ok: true };
});
