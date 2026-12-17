// ExamPlan — created by Hicham Boudouch.
import { load, UserError } from '@/lib/db';
import { file, handle } from '@/lib/http';
import { toSql } from '@/lib/sql';
import { buildWorkbook } from '@/lib/workbook';

export const GET = (_req: Request, ctx: { params: Promise<{ format: string }> }) => handle(async () => {
  const { format } = await ctx.params;
  const { data } = await load();
  const day = new Date().toISOString().slice(0, 10);
  if (format === 'xlsx')
    return file(new Uint8Array(await buildWorkbook(data)), `ExamPlan-${day}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  if (format === 'sql') return file(toSql(data), `examplan-mysql-${day}.sql`, 'application/sql; charset=utf-8');
  if (format === 'json') return file(JSON.stringify(data, null, 2), `examplan-${day}.json`, 'application/json; charset=utf-8');
  throw new UserError('Format inconnu', 404);
});
