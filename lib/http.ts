// ExamPlan — created by Hicham Boudouch.
import { NextResponse } from 'next/server';
import { UserError } from './db.ts';

export async function handle(fn: () => Promise<Response | object>): Promise<Response> {
  try {
    const result = await fn();
    return result instanceof Response ? result : NextResponse.json(result);
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Erreur interne : consultez la fenêtre du serveur.' }, { status: 500 });
  }
}

export const file = (body: BodyInit, name: string, type: string, inline = false) =>
  new Response(body, {
    headers: { 'Content-Type': type, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`, 'Cache-Control': 'no-store' },
  });
