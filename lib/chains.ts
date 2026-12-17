// ExamPlan — created by Hicham Boudouch.
// Planner for PEREQUIS.xlsx: the prerequisite chains come first, everything else is optimised after.
//
// A chain is three modules of one filière: first semester → middle → last (S1 → S3 → S5), each
// one a prerequisite of the next. A chain takes ONE position k of the session: its S1 and S5 exams
// sit in the same morning slot k, its S3 exam in the afternoon slot k of the same day (CR1 → CR3).
// A filière with 7 modules per semester has 7 chains using the 7 positions, so no promotion can
// clash. Among all the ways to cut a filière into chains, and all the ways to order the chains, the
// search keeps the one that best respects the other rules: same-name modules in one slot, a
// professor on few days, no student above 2 exams a day, then the order of the codes. Modules
// of 2H (note) go to CR2 / CR4, and two chains of one day may swap their S3 slots (CR3 / CR4).
import { MAX_PER_DAY, studentGroups } from './rules.ts';
import { isLateSlot, isLong, isMorningTurn, morningYears, paperKey, prereqLinks, sessionModules, yearOf, type Row, type Tables, type Unplaced } from './schema.ts';

const SWAP = 800;
const CLASH = 1e7, LONG = 5_000_000, SPLIT = 100_000, MISSING = 10_000, DAY = 20_000, TOGETHER = 5, ORDER = 100;

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every way to give each first-semester module a middle and a last module, all different. */
function decompositions(first: number[], next: Map<number, number[]>, cap = 5000): [number, number][][] {
  const found: [number, number][][] = [];
  const middle = new Set<number>();
  const last = new Set<number>();
  const cur: [number, number][] = [];
  const rec = (i: number) => {
    if (found.length >= cap) return;
    if (i === first.length) { found.push([...cur]); return; }
    for (const b of next.get(first[i]) ?? [])
      if (!middle.has(b))
        for (const c of next.get(b) ?? [])
          if (!last.has(c)) {
            middle.add(b); last.add(c); cur.push([b, c]);
            rec(i + 1);
            cur.pop(); middle.delete(b); last.delete(c);
          }
  };
  rec(0);
  return found;
}

/** The planning, or null when the data does not allow chains (the paper-by-paper planner then runs). */
export function arrangeChains(t: Tables, slots: Row[]): { slotOf: Map<string, string>; conflicts: Unplaced[] } | null {
  const mods = sessionModules(t);
  const ids = mods.map((m) => String(m.ID));
  const at = new Map(ids.map((id, i) => [id, i]));
  const links = prereqLinks(t).map(([a, b]) => [at.get(a)!, at.get(b)!] as const);
  if (!links.length) return null;
  const next = new Map<number, number[]>();
  for (const [a, b] of links) next.set(a, [...(next.get(a) ?? []), b]);

  const sorted = [...slots].sort((a, b) => Number(a.Jour) - Number(b.Jour) || String(a.Debut).localeCompare(String(b.Debut)));
  const turn = [true, false].map((morning) => sorted.filter((c) => isMorningTurn(t, c) === morning).map((c) => sorted.indexOf(c)));
  const room = Math.min(turn[0].length, turn[1].length);
  const mornings = morningYears(t);

  // Per filière: first / middle / last semesters, and the ways to cut it into chains.
  const filieres = [...new Set(mods.map((m) => String(m.Filiere)))];
  const firsts: number[][] = [];
  const options: [number, number][][][] = [];
  for (const f of filieres) {
    const own = mods.map((m, i) => (m.Filiere === f ? i : -1)).filter((i) => i >= 0);
    const semesters = [...new Set(own.map((i) => Number(mods[i].Semestre)))].sort((a, b) => a - b);
    if (semesters.length !== 3) return null;
    const [s1, s3, s5] = semesters;
    if (!mornings.includes(yearOf(s1)) || mornings.includes(yearOf(s3)) || !mornings.includes(yearOf(s5))) return null;
    const first = own.filter((i) => Number(mods[i].Semestre) === s1).sort((a, b) => String(mods[a].Code).localeCompare(String(mods[b].Code), 'fr', { numeric: true }));
    const n = first.length;
    if (!n || n > room || own.filter((i) => Number(mods[i].Semestre) === s3).length !== n || own.filter((i) => Number(mods[i].Semestre) === s5).length !== n) return null;
    const all = decompositions(first, next);
    if (!all.length) return null;
    firsts.push(first);
    options.push(all);
  }

  // Fixed data of the cost function.
  const key = mods.map((m) => paperKey(m));
  const prof = mods.map((m) => String(m.Responsable ?? ''));
  const off = new Set(t.Indisponibilites.map((r) => `${r.ID}|${r.Creneau}`));
  const natural = mods.map((m) => {
    const same = mods.filter((o) => o.Filiere === m.Filiere && o.Semestre === m.Semestre).sort((a, b) => String(a.Code).localeCompare(String(b.Code), 'fr', { numeric: true }));
    return same.indexOf(m);
  });
  const sharing = new Map<string, number[]>();
  key.forEach((k, i) => sharing.set(k, [...(sharing.get(k) ?? []), i]));
  const shared = [...sharing.values()].filter((v) => v.length > 1);
  const byProf = new Map<string, number[]>();
  prof.forEach((p, i) => { if (p) byProf.set(p, [...(byProf.get(p) ?? []), i]); });
  const crowd = studentGroups(t).map((g) => g.modules.flatMap((m) => at.get(m) ?? []));
  const day = sorted.map((c) => Number(c.Jour));
  const slotId = sorted.map((c) => String(c.ID));
  const late = sorted.map((c) => isLateSlot(c));
  const long = mods.map((m) => isLong(m));

  // State: option of each filière, position of each chain (by its first module).
  const choice = filieres.map(() => 0);
  const place = filieres.map((_, f) => firsts[f].map((_, k) => k));
  // Two positions on one day may swap their afternoon slots (S3 in CR4 instead of CR3, and back).
  const mate = Array.from({ length: room }, (_, p) => {
    for (let q = 0; q < room; q++)
      if (q !== p && day[turn[0][q]] === day[turn[0][p]] && day[turn[1][q]] === day[turn[1][p]]) return q;
    return -1;
  });
  const flip = filieres.map(() => Array<boolean>(room).fill(false));
  const swapped = (f: number, p: number) => mate[p] >= 0 && flip[f][Math.min(p, mate[p])] && place[f].includes(mate[p]);
  const where = new Array<number>(mods.length).fill(-1);
  const fill = (f: number) => {
    options[f][choice[f]].forEach(([b, c], k) => {
      const p = place[f][k];
      where[firsts[f][k]] = turn[0][p];
      where[b] = turn[1][swapped(f, p) ? mate[p] : p];
      where[c] = turn[0][p];
    });
  };
  filieres.forEach((_, f) => fill(f));

  const cost = (): number => {
    let total = 0;
    for (const list of byProf.values()) {
      const sittings = new Map<number, Set<string>>();
      for (const i of list) {
        const s = where[i];
        if (off.has(`${prof[i]}|${slotId[s]}`)) total += CLASH;
        if (!sittings.has(s)) sittings.set(s, new Set());
        sittings.get(s)!.add(key[i]);
      }
      const days = new Map<number, number>();
      for (const [s, papers] of sittings) {
        if (papers.size > 1) total += CLASH * (papers.size - 1);
        days.set(day[s], (days.get(day[s]) ?? 0) + 1);
      }
      for (const n of days.values()) total += DAY - TOGETHER * n * n;
    }
    for (const v of shared) {
      const count = new Map<number, number>();
      let top = 0;
      for (const i of v) top = Math.max(top, count.set(where[i], (count.get(where[i]) ?? 0) + 1).get(where[i])!);
      total += SPLIT * (v.length - top);
    }
    filieres.forEach((_, f) => { for (let p = 0; p < room; p++) if (mate[p] > p && swapped(f, p)) total += SWAP; });
    for (let i = 0; i < mods.length; i++) if (long[i] && !late[where[i]]) total += LONG;
    for (const [a, b] of links) if (day[where[a]] !== day[where[b]]) total += MISSING;
    for (const list of crowd) {
      const days = new Map<number, Set<string>>();
      for (const i of list) {
        const d = day[where[i]];
        if (!days.has(d)) days.set(d, new Set());
        days.get(d)!.add(`${key[i]}|${where[i]}`);
      }
      for (const set of days.values()) total += Math.max(0, set.size - MAX_PER_DAY) * CLASH;
    }
    filieres.forEach((_, f) => options[f][choice[f]].forEach(([b, c], k) => {
      const p = place[f][k];
      for (const i of [firsts[f][k], b, c]) total += ORDER * Math.abs(p - natural[i]);
    }));
    return total;
  };

  const rnd = random(2027);
  const snapshot = () => ({ choice: [...choice], place: place.map((p) => [...p]), flip: flip.map((p) => [...p]) });
  let best = snapshot();
  let bestCost = cost();
  const HOT = 100_000;
  const RUNS = 8, STEPS = 60_000;
  for (let run = 0; run < RUNS; run++) {
    if (run % 2 === 0) {
      // reheat the best so far
      choice.splice(0, choice.length, ...best.choice);
      place.forEach((p, f) => p.splice(0, p.length, ...best.place[f]));
      flip.forEach((p, f) => p.splice(0, p.length, ...best.flip[f]));
    } else {
      // or start again from a random planning
      filieres.forEach((_, f) => {
        choice[f] = Math.floor(rnd() * options[f].length);
        const spots = [...Array(room).keys()];
        for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
        place[f] = spots.slice(0, firsts[f].length);
        flip[f].fill(false);
      });
    }
    filieres.forEach((_, f) => fill(f));
    let current = cost();
    for (let step = 0; step < STEPS; step++) {
      const heat = HOT * Math.pow(0.5 / HOT, step / STEPS);
      const f = Math.floor(rnd() * filieres.length);
      const n = firsts[f].length;
      const saved = { choice: choice[f], place: [...place[f]], flip: [...flip[f]] };
      const dice = rnd();
      if (dice < 0.2 && options[f].length > 1) choice[f] = Math.floor(rnd() * options[f].length);
      else if (dice < 0.4) { const p = Math.floor(rnd() * room); flip[f][p] = !flip[f][p]; }
      else {
        const i = Math.floor(rnd() * n);
        const p = Math.floor(rnd() * room);
        const holder = place[f].indexOf(p);
        if (holder === i) continue;
        if (holder >= 0) place[f][holder] = place[f][i];
        place[f][i] = p;
      }
      fill(f);
      const next = cost();
      if (next <= current || rnd() < Math.exp((current - next) / heat)) {
        current = next;
        if (current < bestCost) { bestCost = current; best = snapshot(); }
      } else {
        choice[f] = saved.choice;
        place[f] = saved.place;
        flip[f] = saved.flip;
        fill(f);
      }
    }
  }
  choice.splice(0, choice.length, ...best.choice);
  place.forEach((p, f) => p.splice(0, p.length, ...best.place[f]));
  flip.forEach((p, f) => p.splice(0, p.length, ...best.flip[f]));
  filieres.forEach((_, f) => fill(f));

  return { slotOf: new Map(ids.map((id, i) => [id, slotId[where[i]]])), conflicts: [] };
}
