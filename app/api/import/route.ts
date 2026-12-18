// ExamPlan — created by Hicham Boudouch.
import { UserError, update } from '@/lib/db';
import { handle } from '@/lib/http';
import { validate } from '@/lib/validate';
import { parseWorkbook } from '@/lib/workbook';

export const POST = (req: Request) => handle(async () => {
  const form = await req.formData();
  const upload = form.get('file');
  if (!(upload instanceof File)) throw new UserError('Choisissez un fichier');
  if (upload.size > 10_000_000) throw new UserError('Fichier trop volumineux (10 Mo maximum)');
  let parsed;
  try {
    parsed = await parseWorkbook(Buffer.from(await upload.arrayBuffer()));
  } catch {
    throw new UserError('Ce fichier n’est pas un classeur Excel .xlsx ou .xlsm lisible');
  }
  const { data, problems } = parsed;
  const errors = problems.length ? problems : validate(data.tables);
  const counts = Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, v.length]));
  counts.Planning = data.exams.length;

  const apply = form.get('apply') === '1';
  if (apply) {
    if (errors.length) throw new UserError('Import refusé : le classeur contient des erreurs');
    await update(undefined, () => data);
  }
  return { errors: errors.slice(0, 50), counts, applied: apply };
});
