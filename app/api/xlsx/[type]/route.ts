// ExamPlan — created by Hicham Boudouch.
import { load, UserError } from '@/lib/db';
import { buildExcelDoc, XLSX_TYPES, type XlsxType } from '@/lib/excel-docs';
import { file, handle } from '@/lib/http';

export const GET = (req: Request, ctx: { params: Promise<{ type: string }> }) => handle(async () => {
  const { type } = await ctx.params;
  if (!Object.hasOwn(XLSX_TYPES, type)) throw new UserError('Document inconnu', 404);
  const q = new URL(req.url).searchParams;
  const get = (k: string) => q.get(k) || undefined;
  const { data } = await load();
  const buffer = await buildExcelDoc(data, type as XlsxType, {
    filiere: get('filiere'), semestre: get('semestre'), prof: get('prof'), local: get('local'), module: get('module'), slot: get('slot'), date: get('date'),
  });
  return file(new Uint8Array(buffer), `${XLSX_TYPES[type as XlsxType]}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
