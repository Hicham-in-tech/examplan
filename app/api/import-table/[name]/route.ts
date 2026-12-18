// ExamPlan — created by Hicham Boudouch.
import { UserError, update } from '@/lib/db';
import { handle } from '@/lib/http';
import { MODES, merge, readTableFile, type Mode } from '@/lib/import-table';
import { table } from '@/lib/schema';
import { validate } from '@/lib/validate';

const strip = (m: string) => m.replace(/, ligne \d+/, '');

export const POST = (req: Request, ctx: { params: Promise<{ name: string }> }) => handle(async () => {
  const def = table((await ctx.params).name);
  if (!def) throw new UserError('Table inconnue', 404);
  const form = await req.formData();
  const upload = form.get('file');
  const mode = String(form.get('mode')) as Mode;
  if (!(upload instanceof File)) throw new UserError('Choisissez un fichier');
  if (!MODES.includes(mode)) throw new UserError('Mode inconnu');
  if (upload.size > 10_000_000) throw new UserError('Fichier trop volumineux (10 Mo maximum)');

  let file;
  try { file = await readTableFile(Buffer.from(await upload.arrayBuffer()), def); }
  catch (e) { throw new UserError(e instanceof Error && e.message.startsWith('Aucune') ? e.message : 'Ce fichier n’est pas un classeur Excel .xlsx lisible'); }

  const apply = form.get('apply') === '1';
  let result = { added: 0, updated: 0, skipped: [] as string[], errors: [] as string[] };
  const change = (data: Parameters<Parameters<typeof update>[1]>[0]) => {
    const m = merge(def, data.tables[def.name], file.rows, mode, file.present);
    const tables = { ...data.tables, [def.name]: m.rows };
    const before = new Set(validate(data.tables).map(strip));
    const errors = validate(tables).filter((e) => !before.has(strip(e)));
    result = { added: m.added, updated: m.updated, skipped: m.skipped, errors };
    return { data: { ...data, tables }, errors };
  };
  if (apply) {
    await update(undefined, (data) => {
      const { data: next, errors } = change(data);
      if (errors.length) throw new UserError(`Import refusé : ${errors.slice(0, 5).join(' ; ')}`);
      return next;
    });
  } else {
    const { load } = await import('@/lib/db');
    change((await load()).data);
  }
  return { ...result, errors: result.errors.slice(0, 50), skipped: result.skipped.slice(0, 50), applied: apply, read: file.rows.length };
});
