// ExamPlan — created by Hicham Boudouch.
// The scheduling rules, in one place: used by the planner, by the audit and by the
// drag-and-drop screen to say which rules a placement respects.
import {
  clash, dayLabel, isLateSlot, isLong, isMorningTurn, morningYears, paperKey, prereqLinks, sessionModules, yearOf,
  type Data, type Row, type Tables,
} from './schema.ts';

export const RULES = [
  { id: 'prereq', label: 'Prérequis (PEREQUIS) : un module et ses prérequis le même jour', hard: true },
  { id: 'turn', label: 'S1 et S5 le matin, S3 l’après-midi', hard: true },
  { id: 'promo', label: 'Un seul examen par promotion et par créneau', hard: true },
  { id: 'filiere', label: 'Pas de chevauchement entre deux années d’une filière', hard: true },
  { id: 'prof-slot', label: 'Aucun professeur avec deux épreuves à la fois', hard: true },
  { id: 'students', label: 'Aucun étudiant avec plus de 2 examens par jour', hard: true },
  { id: 'chain', label: 'Chaîne S1 → S3 → S5 : S1 et S5 au même créneau, S3 l’après-midi du même jour', hard: false },
  { id: 'long', label: 'Modules de 2H en CR2 (S1/S5) ou CR4 (S3)', hard: false },
  { id: 'paper', label: 'Même module = même créneau dans toutes les filières', hard: false },
  { id: 'prof-day', label: 'Examens d’un professeur regroupés sur un jour', hard: false },
  { id: 'dispo', label: 'Professeur disponible', hard: false },
] as const;
export type RuleId = (typeof RULES)[number]['id'];

/** ok = null when the rule cannot be checked (no student list yet). */
export interface Rule { id: RuleId; label: string; hard: boolean; ok: boolean | null; detail: string }

export const MAX_PER_DAY = 2;

/**
 * The exams each student sits in the session: every module of their own filière and semester,
 * plus the modules listed in Inscriptions (debts from other semesters).
 */
export function studentModules(t: Tables): Map<string, Set<string>> {
  const session = sessionModules(t);
  const byStudent = new Map<string, Set<string>>();
  for (const s of t.Etudiants) {
    const own = session.filter((m) => m.Filiere === s.Filiere && String(m.Semestre) === String(s.Semestre));
    byStudent.set(String(s.ID), new Set(own.map((m) => String(m.ID))));
  }
  const ids = new Set(session.map((m) => String(m.ID)));
  for (const r of t.Inscriptions) {
    if (!ids.has(String(r.Module))) continue;
    if (!byStudent.has(String(r.Etudiant))) byStudent.set(String(r.Etudiant), new Set());
    byStudent.get(String(r.Etudiant))!.add(String(r.Module));
  }
  return byStudent;
}

/** Distinct module lists, with the number of students and one example of each. */
export function studentGroups(t: Tables): { modules: string[]; count: number; example: string }[] {
  const groups = new Map<string, { modules: string[]; count: number; example: string }>();
  for (const [id, set] of studentModules(t)) {
    if (set.size <= MAX_PER_DAY) continue;
    const modules = [...set].sort();
    const key = modules.join('|');
    const g = groups.get(key) ?? { modules, count: 0, example: id };
    g.count++;
    groups.set(key, g);
  }
  return [...groups.values()];
}

export interface DayOverload { example: string; count: number; day: number; modules: string[] }

/** Students sitting more than MAX_PER_DAY exams on one day. `where` maps module → slot id. */
export function overloads(t: Tables, where: Map<string, string>): DayOverload[] {
  const day = new Map(t.Creneaux.map((c) => [String(c.ID), Number(c.Jour)]));
  const found: DayOverload[] = [];
  for (const g of studentGroups(t)) {
    const perDay = new Map<number, string[]>();
    for (const m of g.modules) {
      const d = day.get(where.get(m) ?? '');
      if (d === undefined) continue;
      perDay.set(d, [...(perDay.get(d) ?? []), m]);
    }
    for (const [d, list] of perDay)
      if (list.length > MAX_PER_DAY) found.push({ example: g.example, count: g.count, day: d, modules: list });
  }
  return found;
}

interface Context {
  mods: Map<string, Row>;
  slots: Map<string, Row>;
  day: Map<string, number>;
  where: Map<string, string>;
  byPaper: Map<string, Row[]>;
  crowd: ReturnType<typeof studentGroups>;
  /** Modules linked by a prerequisite, whichever way. */
  linked: Map<string, string[]>;
  /** For a module at either end of a chain S1 → S3 → S5: the module at the other end. */
  ends: Map<string, string[]>;
  /** For the module in the middle of a chain: the two ends. */
  middle: Map<string, [string, string][]>;
}
const cache = new WeakMap<Data, Context>();

/** Everything evaluate() needs, computed once per planning (the planning object is never mutated). */
function context(data: Data): Context {
  const hit = cache.get(data);
  if (hit) return hit;
  const t = data.tables;
  const mods = new Map(sessionModules(t).map((m) => [String(m.ID), m]));
  const byPaper = new Map<string, Row[]>();
  for (const m of mods.values()) byPaper.set(paperKey(m), [...(byPaper.get(paperKey(m)) ?? []), m]);
  const links = prereqLinks(t);
  const linked = new Map<string, string[]>();
  const add = <V,>(map: Map<string, V[]>, k: string, v: V) => map.set(k, [...(map.get(k) ?? []), v]);
  for (const [a, b] of links) { add(linked, a, b); add(linked, b, a); }
  const ends = new Map<string, string[]>();
  const middle = new Map<string, [string, string][]>();
  for (const [a, b] of links) for (const [b2, c] of links) if (b === b2) { add(ends, a, c); add(ends, c, a); add(middle, b, [a, c]); }
  const ctx: Context = {
    linked, ends, middle,
    mods, byPaper,
    slots: new Map(t.Creneaux.map((c) => [String(c.ID), c])),
    day: new Map(t.Creneaux.map((c) => [String(c.ID), Number(c.Jour)])),
    where: new Map(data.exams.map((e) => [e.module, e.creneau])),
    crowd: studentGroups(t),
  };
  cache.set(data, ctx);
  return ctx;
}

/** The rules a module respects at its current slot, or at `slotId` if it were moved there (with its group). */
export function evaluate(data: Data, moduleId: string, slotId?: string): Rule[] {
  const t = data.tables;
  const { mods, byPaper, crowd } = context(data);
  const me = mods.get(moduleId);
  const target = slotId ?? context(data).where.get(moduleId);
  const slot = context(data).slots.get(String(target));
  if (!me || !slot) return [];
  // Modules of one name usually sit together; the group is the ones that share this module's slot now.
  const all = byPaper.get(paperKey(me)) ?? [me];
  const now = context(data).where.get(moduleId);
  const group = all.filter((m) => String(m.ID) === moduleId || (now !== undefined && context(data).where.get(String(m.ID)) === now));
  const where = slotId ? new Map(context(data).where) : context(data).where;
  if (slotId) group.forEach((m) => where.set(String(m.ID), slotId));
  const inGroup = new Set(group.map((m) => String(m.ID)));
  const others = [...where].filter(([id, s]) => s === target && !inGroup.has(id)).map(([id]) => mods.get(id)).filter((m): m is Row => !!m);

  const out: Rule[] = [];
  const add = (id: RuleId, ok: boolean | null, detail = '') => {
    const rule = RULES.find((r) => r.id === id)!;
    out.push({ id, label: rule.label, hard: rule.hard, ok, detail });
  };
  const list = (rows: Row[]) => rows.map((m) => String(m.ID)).join(', ');

  // Prerequisites. A module with linked modules needs at least one of them on its day; a move is
  // also judged by what it does to the linked modules it leaves behind.
  const { linked, ends, middle } = context(data);
  const dayOf = (id: string) => { const s = where.get(id); return s ? context(data).day.get(s) : undefined; };
  const alone = (id: string) => {
    const placed = (linked.get(id) ?? []).filter((o) => dayOf(o) !== undefined);
    return placed.length > 0 && !placed.some((o) => dayOf(o) === dayOf(id));
  };
  const watched = slotId ? [...new Set(group.flatMap((m) => [String(m.ID), ...(linked.get(String(m.ID)) ?? [])]))] : [...inGroup];
  const lonely = watched.filter((id) => dayOf(id) !== undefined && alone(id));
  add('prereq', !lonely.length, lonely.length
    ? lonely.slice(0, 3).map((id) => `${id} n’est pas le même jour que ${(linked.get(id) ?? []).join(' / ')}`).join(' ; ') : '');

  const morning = morningYears(t).includes(yearOf(me.Semestre));
  add('turn', morning === isMorningTurn(t, slot), morning ? `S${me.Semestre} passe le matin` : `S${me.Semestre} passe l’après-midi`);

  const samePromo = others.filter((o) => group.some((m) => m.Filiere === o.Filiere && m.Semestre === o.Semestre));
  add('promo', !samePromo.length, samePromo.length ? `déjà ${list(samePromo)} pour cette promotion` : '');

  const crossYear = others.filter((o) => group.some((m) => m.Semestre !== o.Semestre && clash(t, m, o)));
  add('filiere', !crossYear.length, crossYear.length ? `conflit avec ${list(crossYear)}` : '');

  const busyProf = group.flatMap((m) => others.filter((o) => m.Responsable && o.Responsable === m.Responsable));
  add('prof-slot', !busyProf.length, busyProf.length ? `responsable aussi de ${list(busyProf)}` : '');

  if (!crowd.length) add('students', null, 'ajoutez les étudiants avec dettes pour vérifier');
  else {
    const bad = overloads(t, where).filter((o) => o.day === Number(slot.Jour) && o.modules.some((m) => inGroup.has(m)));
    add('students', !bad.length, bad.length ? `${bad[0].count} étudiant(s) ont ${bad[0].modules.length} examens le même jour (${bad[0].modules.join(', ')})` : '');
  }

  const placed = new Set(where.keys());
  const slotsOf = (m: Row) => [...where].filter(([id]) => mods.get(id)?.Responsable === m.Responsable && placed.has(id));
  const day = context(data).day;
  const spread = [...new Set(group.map((m) => String(m.Responsable ?? '')).filter(Boolean))].flatMap((p) => {
    const days = new Set(slotsOf({ Responsable: p }).map(([, s]) => day.get(s)));
    return days.size > 1 ? [`${t.Professeurs.find((x) => x.ID === p)?.Nom ?? p} : ${[...days].map((d) => dayLabel(t, Number(d)).split(' ').slice(0, 2).join(' ')).join(' + ')}`] : [];
  });
  add('prof-day', !spread.length, spread.join(' ; '));

  const apart = [...inGroup].filter((id) => {
    const mine = where.get(id);
    const partners = ends.get(id) ?? [];
    const pairs = middle.get(id) ?? [];
    if (!partners.length && !pairs.length) return false;
    return !(partners.some((o) => where.get(o) === mine) || pairs.some(([a, c]) => where.get(a) === where.get(c)));
  });
  add('chain', !apart.length, apart.length ? `${apart[0]} : aucun module de sa chaîne (${(ends.get(apart[0]) ?? (middle.get(apart[0]) ?? []).map((p) => p.join(' + '))).slice(0, 3).join(', ')}) au créneau attendu` : '');

  const longs = group.filter((m) => isLong(m));
  add('long', !longs.length || isLateSlot(slot), longs.length && !isLateSlot(slot) ? `${list(longs)} : 2H, à placer en CR2 ou CR4` : '');

  const slots = new Set(all.map((m) => where.get(String(m.ID))));
  const together = slots.size <= 1;
  add('paper', together, together ? '' : `les ${all.length} modules « ${me.Intitule} » ne sont pas tous au même créneau`);

  const away = group.filter((m) => m.Responsable && t.Indisponibilites.some((r) => r.ID === m.Responsable && r.Creneau === target));
  add('dispo', !away.length, away.length ? `${list(away)} : responsable indisponible` : '');
  return out;
}

/** For every rule: how many planned exams respect it. */
export function summary(data: Data) {
  const stat = new Map<RuleId, { fail: number; checked: boolean; sample: string[] }>(RULES.map((r) => [r.id, { fail: 0, checked: true, sample: [] }]));
  for (const e of data.exams)
    for (const r of evaluate(data, e.module)) {
      const s = stat.get(r.id)!;
      if (r.ok === null) s.checked = false;
      else if (!r.ok) { s.fail++; if (s.sample.length < 4) s.sample.push(e.module); }
    }
  return RULES.map((r) => ({ ...r, ...stat.get(r.id)!, total: data.exams.length }));
}
