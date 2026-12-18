// ExamPlan — created by Hicham Boudouch.
import { UserError } from '@/lib/db';
import { file, handle } from '@/lib/http';
import { buildTemplate } from '@/lib/import-table';
import { table } from '@/lib/schema';

export const GET = (_: Request, ctx: { params: Promise<{ name: string }> }) => handle(async () => {
  const { name } = await ctx.params;
  if (name !== 'all' && !table(name)) throw new UserError('Table inconnue', 404);
  return file(new Uint8Array(await buildTemplate(name)), `modele-${name === 'all' ? 'complet' : name.toLowerCase()}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
