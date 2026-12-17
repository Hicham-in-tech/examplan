// ExamPlan — created by Hicham Boudouch.
// FSAT exam scheduling rules, room allocation and independent audit.
//
// Slots are chosen in arrange.ts (professors' exams grouped by day). Years 1 and 3 sit in the morning and year 2 in the afternoon (parameter
// "Annees matin"), because a student may still owe a year-1 module while in year 2.
// Saturday has no morning: CR3 takes the morning turn and CR4 the afternoon turn.
import {
  clash, dayLabel, isMorningTurn, morningYears, paperKey, sessionModules, slotLabel, yearOf,
  type Data, type Exam, type Issue, type Row, type Tables, type Unplaced,
} from './schema.ts';
import { arrange } from './arrange.ts';
import { MAX_PER_DAY, overloads, summary } from './rules.ts';

const bySlot = (a: Row, b: Row) => Number(a.Jour) - Number(b.Jour) || String(a.Debut).localeCompare(String(b.Debut));

export const seatsNeeded = (t: Tables, moduleId: string): number => {
  const m = t.Modules.find((r) => r.ID === moduleId);
  const enrolled = t.Inscriptions.filter((r) => r.Module === moduleId).length;
  return Math.max(Number(m?.Effectif ?? 0), enrolled);
};

const blocked = (t: Tables) => new Set(t.Indisponibilites.map((r) => `${r.ID}|${r.Creneau}`));

/**
 * Picks rooms for `seats` students. Rooms of priority 1 and 2 (amphis, TD rooms) are used
 * first, libraries (3) only when those are not enough, then the reserve rooms (4+).
 */
function pickRooms(free: Row[], seats: number): { room: Row; seats: number }[] | null {
  const tiers = [...new Set(free.map((r) => Math.max(2, Number(r.Priorite) || 2)))].sort((a, b) => a - b);
  for (const tier of tiers) {
    const pool = free.filter((r) => (Number(r.Priorite) || 2) <= tier)
      .sort((a, b) => Number(a.Capacite) - Number(b.Capacite) || (Number(a.Priorite) || 2) - (Number(b.Priorite) || 2));
    const picked: { room: Row; seats: number }[] = [];
    let remaining = seats;
    while (remaining > 0 && pool.length) {
      let i = pool.findIndex((r) => Number(r.Capacite) >= remaining);
      if (i < 0) i = pool.length - 1;
      const [room] = pool.splice(i, 1);
      const take = Math.min(remaining, Number(room.Capacite));
      picked.push({ room, seats: take });
      remaining -= take;
    }
    if (remaining <= 0) return picked;
  }
  return null;
}

/** Builds one exam in a slot, given the rooms and people already taken in that slot. */
function allocate(t: Tables, module: Row, slot: string, rooms: Set<string>, people: Set<string>): Exam | string {
  const id = String(module.ID);
  const off = blocked(t);
  const seats = seatsNeeded(t, id);
  if (!(seats > 0)) return 'Effectif nul';
  const free = t.Locaux.filter((l) => Number(l.Capacite) > 0 && !rooms.has(String(l.ID)) && !off.has(`${l.ID}|${slot}`));
  const picked = pickRooms(free, seats);
  if (!picked) return 'Capacité des locaux libres insuffisante';

  // The responsible sits in the first room; the other places stay empty (Pers 1, Pers 2…).
  const resp = String(module.Responsable ?? '');
  return {
    module: id,
    creneau: slot,
    rooms: picked.map(({ room, seats: effectif }, i) => {
      rooms.add(String(room.ID));
      const profs = Array<string>(Math.max(1, Number(room.Surveillants) || 1)).fill('');
      if (i === 0 && resp && !people.has(resp) && !off.has(`${resp}|${slot}`)) {
        profs[0] = resp;
        people.add(resp);
      }
      return { local: String(room.ID), effectif, profs };
    }),
  };
}

export function generate(t: Tables): { exams: Exam[]; conflicts: Unplaced[] } {
  const slots = [...t.Creneaux].sort(bySlot);
  const { slotOf, conflicts } = arrange(t, slots);
  const perSlot = new Map<string, Row[]>();
  for (const m of sessionModules(t)) {
    const id = slotOf.get(String(m.ID));
    if (!id) continue;
    if (!perSlot.has(id)) perSlot.set(id, []);
    perSlot.get(id)!.push(m);
  }

  const exams: Exam[] = [];
  for (const slot of slots) {
    const rooms = new Set<string>();
    const people = new Set<string>();
    // Biggest groups choose their rooms first.
    const here = (perSlot.get(String(slot.ID)) ?? [])
      .sort((a, b) => seatsNeeded(t, String(b.ID)) - seatsNeeded(t, String(a.ID)));
    for (const m of here) {
      const result = allocate(t, m, String(slot.ID), rooms, people);
      if (typeof result === 'string') conflicts.push({ module: String(m.ID), motif: result });
      else exams.push(result);
    }
  }
  const rank = new Map(t.Modules.map((m, i) => [String(m.ID), i]));
  exams.sort((a, b) => rank.get(a.module)! - rank.get(b.module)!);
  return { exams, conflicts };
}

/**
 * Moves (or places) a module, together with the modules of the same name in the other filières,
 * leaving every other exam untouched.
 */
export function moveExam(data: Data, moduleId: string, slot: string, force = false): Exam[] | string {
  const t = data.tables;
  const module = t.Modules.find((m) => m.ID === moduleId);
  if (!module || !t.Creneaux.some((c) => c.ID === slot)) return 'Module ou créneau inconnu';
  // Same-name modules that sit together move together; one that already sits apart stays where it is.
  const sitting = new Map(data.exams.map((e) => [e.module, e.creneau]));
  const now = sitting.get(moduleId);
  const group = sessionModules(t).filter((m) => paperKey(m) === paperKey(module) && (now === undefined || m.ID === moduleId || sitting.get(String(m.ID)) === now))
    .sort((a, b) => seatsNeeded(t, String(b.ID)) - seatsNeeded(t, String(a.ID)));
  if (!group.some((m) => m.ID === moduleId)) group.push(module);
  const moving = new Set(group.map((m) => String(m.ID)));
  const rooms = new Set<string>();
  const people = new Set<string>();
  for (const e of data.exams) {
    if (moving.has(e.module) || e.creneau !== slot) continue;
    const other = t.Modules.find((m) => m.ID === e.module);
    for (const m of group) {
      const why = other && clash(t, m, other);
      if (why && !force) return `${m.ID} : ${why}`;
      const students = new Set(t.Inscriptions.filter((r) => r.Module === m.ID).map((r) => String(r.Etudiant)));
      if (!force && t.Inscriptions.some((r) => r.Module === e.module && students.has(String(r.Etudiant))))
        return 'des étudiants inscrits ont déjà un examen';
    }
    e.rooms.forEach((r) => { rooms.add(r.local); r.profs.forEach((p) => p && people.add(p)); });
  }
  const exams: Exam[] = [];
  for (const m of group) {
    const result = allocate(t, m, slot, rooms, people);
    if (typeof result === 'string') return `${m.ID} : ${result}`;
    exams.push(result);
  }
  return exams;
}

/** Checks the stored planning from scratch: it may have been edited in Excel or be out of date. */
export function audit(data: Data): Issue[] {
  const t = data.tables;
  const issues: Issue[] = [];
  const modules = new Map(t.Modules.map((m) => [String(m.ID), m]));
  const slots = new Map(t.Creneaux.map((c) => [String(c.ID), c]));
  const rooms = new Map(t.Locaux.map((l) => [String(l.ID), l]));
  const profs = new Map(t.Professeurs.map((p) => [String(p.ID), p]));
  const off = blocked(t);
  const mornings = morningYears(t);
  const load = new Map<string, number>();
  const planned = new Set<string>();
  const perSlot = new Map<string, Exam[]>();
  let empty = 0;

  for (const e of data.exams) {
    const err = (message: string) => issues.push({ level: 'error', module: e.module, message: `${e.module} : ${message}` });
    const m = modules.get(e.module), c = slots.get(e.creneau);
    if (!m) { err('module supprimé mais encore planifié'); continue; }
    if (!c) { err(`créneau ${e.creneau} inexistant`); continue; }
    if (planned.has(e.module)) err('planifié deux fois');
    planned.add(e.module);
    if (!perSlot.has(e.creneau)) perSlot.set(e.creneau, []);
    perSlot.get(e.creneau)!.push(e);
    if (mornings.includes(yearOf(m.Semestre)) !== isMorningTurn(t, c))
      issues.push({ level: 'warning', module: e.module, message: `${e.module} : placé hors de la demi-journée prévue` });

    let seats = 0;
    for (const r of e.rooms) {
      const room = rooms.get(r.local);
      if (!room) { err(`local ${r.local} inexistant`); continue; }
      if (off.has(`${r.local}|${e.creneau}`)) err(`local ${r.local} indisponible`);
      if (r.effectif > Number(room.Capacite)) err(`${room.Nom} en sur-capacité`);
      seats += r.effectif;
      if (r.profs.length < Math.max(1, Number(room.Surveillants) || 1)) err(`surveillants manquants en ${room.Nom}`);
      for (const p of r.profs) {
        if (!p) { empty++; continue; }
        if (!profs.has(p)) { err(`surveillant ${p} inexistant`); continue; }
        if (off.has(`${p}|${e.creneau}`)) err(`surveillant ${p} indisponible`);
        load.set(p, (load.get(p) ?? 0) + 1);
      }
    }
    if (seats < seatsNeeded(t, e.module)) err(`places insuffisantes (${seats}/${seatsNeeded(t, e.module)})`);
  }

  for (const [slot, exams] of perSlot) {
    const when = slotLabel(t, slot);
    const usedRoom = new Map<string, string>();
    const usedPerson = new Map<string, string>();
    const owners = new Map<string, Map<string, string>>(); // responsible -> paper -> a module code
    exams.forEach((e, i) => {
      const m = modules.get(e.module)!;
      const err = (message: string) => issues.push({ level: 'error', module: e.module, message: `${e.module} : ${message} (${when})` });
      for (const other of exams.slice(i + 1)) {
        const why = clash(t, m, modules.get(other.module)!);
        if (why) err(`${why} avec ${other.module}`);
        const mine = new Set(t.Inscriptions.filter((r) => r.Module === e.module).map((r) => String(r.Etudiant)));
        if (t.Inscriptions.some((r) => r.Module === other.module && mine.has(String(r.Etudiant))))
          err(`étudiants communs avec ${other.module}`);
      }
      for (const r of e.rooms) {
        if (usedRoom.has(r.local)) err(`local ${r.local} déjà pris par ${usedRoom.get(r.local)}`);
        usedRoom.set(r.local, e.module);
        for (const p of r.profs.filter(Boolean)) {
          if (usedPerson.has(p)) err(`${p} surveille deux locaux à la fois`);
          usedPerson.set(p, e.module);
        }
      }
      if (m.Responsable) {
        const p = String(m.Responsable);
        if (!owners.has(p)) owners.set(p, new Map());
        owners.get(p)!.set(paperKey(m), String(m.Code));
      }
    });
    // Modules of the same name are one paper shared by several filières.
    for (const [p, papers] of owners)
      if (papers.size > 1)
        issues.push({ level: 'warning', message: `${profs.get(p)?.Nom ?? p} est responsable de ${[...papers.values()].join(' et ')} en même temps (${when})` });
  }

  for (const o of overloads(t, new Map(data.exams.map((e) => [e.module, e.creneau]))).slice(0, 20))
    issues.push({ level: 'error', module: o.modules[0], message: `${o.count} étudiant(s) dont ${o.example} : ${o.modules.length} examens (max ${MAX_PER_DAY}) le ${dayLabel(t, o.day)} — ${o.modules.join(', ')}` });

  // Prerequisites (PEREQUIS.xlsx): the first rule of the planning.
  const prereq = summary(data).find((r) => r.id === 'prereq');
  if (prereq?.fail) issues.push({ level: 'error', module: prereq.sample[0], message: `Prérequis non respectés : ${prereq.fail} examen(s) sans aucun module lié le même jour (ex. ${prereq.sample.join(', ')})` });

  const together = new Map<string, { names: string[]; slots: Set<string> }>();
  for (const e of data.exams) {
    const m = modules.get(e.module);
    if (!m) continue;
    const group = together.get(paperKey(m)) ?? { names: [], slots: new Set<string>() };
    together.set(paperKey(m), group);
    group.names.push(e.module);
    group.slots.add(e.creneau);
  }
  for (const g of together.values())
    if (g.slots.size > 1)
      issues.push({ level: 'warning', message: `Même module à des créneaux différents : ${g.names.join(', ')}` });

  for (const [p, n] of load) {
    const max = Number(profs.get(p)?.['Charge max'] ?? 0);
    if (n > max) issues.push({ level: 'error', message: `${p} : ${n} surveillances pour un maximum de ${max}` });
  }
  for (const m of sessionModules(t)) {
    if (!planned.has(String(m.ID)))
      issues.push({ level: 'warning', module: String(m.ID), message: `${m.ID} : non planifié` });
    else if (!m.Responsable)
      issues.push({ level: 'warning', module: String(m.ID), message: `${m.ID} : aucun responsable renseigné` });
  }
  if (empty) issues.push({ level: 'warning', message: `${empty} places de surveillance à compléter (Pers 1, Pers 2…)` });
  return issues;
}
