// ExamPlan — created by Hicham Boudouch.
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(req: NextRequest) {
  const host = req.headers.get('host') ?? '';
  const origin = req.headers.get('origin');
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  if (!local || (req.method !== 'GET' && origin && new URL(origin).host !== host))
    return new NextResponse('Accès refusé', { status: 403 });
  return NextResponse.next();
}
