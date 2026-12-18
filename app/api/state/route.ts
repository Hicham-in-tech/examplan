// ExamPlan — created by Hicham Boudouch.
import { DB_PATH, load } from '@/lib/db';
import { audit } from '@/lib/engine';
import { handle } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = () => handle(async () => {
  const { data, version } = await load();
  return { ...data, version, issues: audit(data), path: DB_PATH };
});
