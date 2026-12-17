// ExamPlan — created by Hicham Boudouch.
// Filtering shared by the PDF and Excel documents.
import type { Data, Exam, Row } from './schema.ts';

export interface Filter { filiere?: string; semestre?: string; prof?: string; local?: string; module?: string; slot?: string; date?: string }

export const byId = (rows: Row[]) => new Map(rows.map((r) => [String(r.ID), r]));

export function selectExams(data: Data, f: Filter): Exam[] {
  const modules = byId(data.tables.Modules), slots = byId(data.tables.Creneaux);
  return data.exams
    .filter((e) => {
      const m = modules.get(e.module);
      return m && slots.has(e.creneau)
        && (!f.filiere || m.Filiere === f.filiere)
        && (!f.semestre || String(m.Semestre) === f.semestre)
        && (!f.module || e.module === f.module)
        && (!f.slot || e.creneau === f.slot)
        && (!f.date || slots.get(e.creneau)!.Date === f.date)
        && (!f.local || e.rooms.some((r) => r.local === f.local))
        && (!f.prof || m.Responsable === f.prof || e.rooms.some((r) => r.profs.includes(f.prof!)));
    })
    .sort((a, b) => {
      const x = slots.get(a.creneau)!, y = slots.get(b.creneau)!;
      return Number(x.Jour) - Number(y.Jour) || String(x.Debut).localeCompare(String(y.Debut)) || a.module.localeCompare(b.module);
    });
}

/** Names of the people in a room; empty places are numbered Pers 1, Pers 2… */
export function seatsOf(profs: string[], name: (id: string) => string): { name: string; id: string }[] {
  let n = 0;
  return profs.map((id) => ({ id, name: id ? name(id) : `Pers ${++n} : ` }));
}
