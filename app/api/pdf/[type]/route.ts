// ExamPlan — created by Hicham Boudouch.
import { load, UserError } from '@/lib/db';
import { file, handle } from '@/lib/http';
import { buildPdf, PDF_TYPES, type PdfType } from '@/lib/pdf';

export const GET = (req: Request, ctx: { params: Promise<{ type: string }> }) => handle(async () => {
  const { type } = await ctx.params;
  if (!Object.hasOwn(PDF_TYPES, type)) throw new UserError('Document inconnu', 404);
  const q = new URL(req.url).searchParams;
  const get = (k: string) => q.get(k) || undefined;
  const { data } = await load();
  const pdf = buildPdf(data, type as PdfType, {
    filiere: get('filiere'), semestre: get('semestre'), prof: get('prof'), local: get('local'), module: get('module'), slot: get('slot'), date: get('date'),
  });
  return file(pdf, `${type}.pdf`, 'application/pdf', q.get('download') !== '1');
});
