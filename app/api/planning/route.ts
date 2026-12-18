// ExamPlan — created by Hicham Boudouch.
import { UserError, update } from '@/lib/db';
import { generate, moveExam } from '@/lib/engine';
import { handle } from '@/lib/http';
import { buildSlots, param, parseHours, type Exam } from '@/lib/schema';
import { validate } from '@/lib/validate';

type Body =
  | { action: 'generate'; version: string }
  | { action: 'move'; version: string; module: string; creneau: string }
  | { action: 'remove'; version: string; module: string }
  | { action: 'clear'; version: string }
  | { action: 'restore'; version: string; exams: Exam[] }
  | { action: 'calendar'; version: string; start: string };

export const POST = (req: Request) => handle(async () => {
  const body = (await req.json()) as Body;
  await update(body.version, (data) => {
    const others = (module: string) => data.exams.filter((e) => e.module !== module);
    switch (body.action) {
      case 'generate': {
        const errors = validate(data.tables);
        if (errors.length) throw new UserError(`Corrigez les données avant de générer : ${errors.slice(0, 5).join(' ; ')}`);
        return { ...data, ...generate(data.tables) };
      }
      case 'move': {
        const result = moveExam(data, body.module, body.creneau, true);
        if (typeof result === 'string') throw new UserError(`Déplacement impossible : ${result}.`);
        const moved = new Set(result.map((e) => e.module));
        return {
          ...data,
          exams: [...data.exams.filter((e) => !moved.has(e.module)), ...result],
          conflicts: data.conflicts.filter((c) => !moved.has(c.module)),
        };
      }
      case 'remove':
        return { ...data, exams: others(body.module) };
      case 'restore': {
        // Undo / redo: put back a planning the screen kept, dropping anything that no longer exists.
        if (!Array.isArray(body.exams)) throw new UserError('Planning à restaurer invalide');
        const modules = new Set(data.tables.Modules.map((m) => String(m.ID)));
        const slots = new Set(data.tables.Creneaux.map((c) => String(c.ID)));
        const rooms = new Set(data.tables.Locaux.map((l) => String(l.ID)));
        const seen = new Set<string>();
        const exams = body.exams.filter((e) => {
          const ok = e && modules.has(e.module) && slots.has(e.creneau) && !seen.has(e.module)
            && Array.isArray(e.rooms) && e.rooms.every((r) => rooms.has(String(r.local)) && Array.isArray(r.profs));
          if (ok) seen.add(e.module);
          return ok;
        });
        return { ...data, exams, conflicts: data.conflicts.filter((c) => !seen.has(c.module)) };
      }
      case 'clear':
        return { ...data, exams: [], conflicts: [] };
      case 'calendar': {
        if (Number.isNaN(Date.parse(body.start))) throw new UserError('Date de début invalide');
        // Slot IDs stay the same, so an existing planning keeps its place in the sequence.
        const hours = param(data.tables, 'Horaires');
        if (!parseHours(hours)) throw new UserError('Paramètre « Horaires » invalide (4 créneaux HH:MM-HH:MM séparés par des virgules)');
        const rows = data.tables.Parametres.map((r) => (r.Cle === 'Debut session' ? { ...r, Valeur: body.start } : r));
        if (!rows.some((r) => r.Cle === 'Horaires')) rows.push({ Cle: 'Horaires', Valeur: hours });
        const tables = { ...data.tables, Creneaux: buildSlots(body.start, hours), Parametres: rows };
        return { ...data, tables };
      }
      default:
        throw new UserError('Action inconnue');
    }
  });
  return { ok: true };
});
