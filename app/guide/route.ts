// ExamPlan — created by Hicham Boudouch.
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const html = await fs.readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), '..', 'GUIDE.html'), 'utf8');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
