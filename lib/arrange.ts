// ExamPlan — created by Hicham Boudouch.
// Chooses the slot of every module of the session.
//
// Never broken: a promotion has one exam per slot, inside its own half-day (S1/S5 apart from
// S3); modules of the same name in several filières are one paper held in one slot; a professor
// is never responsible for two different papers at once.
// Then, in this order: each professor's exams on as few days as possible, and module k in the
// k-th slot (M111, M112…) wherever the first aim does not require otherwise.
import { arrangeChains } from './chains.ts';
import { studentGroups, MAX_PER_DAY } from './rules.ts';
import { isMorningTurn, morningYears, paperKey, prereqLinks, sessionModules, yearOf, type Row, type Tables, type Unplaced } from './schema.ts';

interface Paper {
  modules: Row[];
  natural: number[]; // position of each module in its promotion (0 = first code)
  promos: string[];
  profs: string[];
  turn: Row[]; // the slots of its half-day, in date order
}

const CLASH = 1e7, DAY = 1000, TOGETHER = 5, ORDER = 100;
// Prerequisites (PEREQUIS.xlsx) outweigh everything but the hard rules.
const NO_LINK = 30_000, MISSING = 1_500, CHAIN = 4_000, POSITION = 300;

/** Fixed seed: the same workbook always gives the same planning. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** A slot index per paper such that no promotion has two at once, or null. */
function colour(papers: Paper[], turn: Row[]): number[] | null {
  const chosen: number[] = papers.map(() => -1);
  const busy = new Set<string>(); // "promo|index"
  let budget = 100_000;
  const options = (p: Paper) => [...new Set([p.natural[0], ...turn.keys()])]
    .filter((x) => x < turn.length && p.promos.every((q) => !busy.has(`${q}|${x}`)));
  const solve = (left: number): boolean => {
    if (!left) return true;
    if (!budget--) return false;
    let pick = -1;
    let choices: number[] = [];
    papers.forEach((p, i) => {
      if (chosen[i] >= 0) return;
      const o = options(p);
      if (pick < 0 || o.length < choices.length || (o.length === choices.length && p.promos.length > papers[pick].promos.length)) {
        pick = i;
        choices = o;
      }
    });
    for (const x of choices) {
      chosen[pick] = x;
      papers[pick].promos.forEach((q) => busy.add(`${q}|${x}`));
      if (solve(left - 1)) return true;
      chosen[pick] = -1;
      papers[pick].promos.forEach((q) => busy.delete(`${q}|${x}`));
    }
    return false;
  };
  return solve(papers.length) ? chosen : null;
}

/** Prerequisite chains first (PEREQUIS); the paper-by-paper search only when the data has no chains. */
export function arrange(t: Tables, slots: Row[]): { slotOf: Map<string, string>; conflicts: Unplaced[] } {
  return arrangeChains(t, slots) ?? arrangePapers(t, slots);
}

function arrangePapers(t: Tables, slots: Row[]): { slotOf: Map<string, string>; conflicts: Unplaced[] } {
  const mornings = morningYears(t);
  const turns = [true, false].map((morning) => slots.filter((c) => isMorningTurn(t, c) === morning));
  const conflicts: Unplaced[] = [];
  const off = new Set(t.Indisponibilites.map((r) => `${r.ID}|${r.Creneau}`));

  const promos = new Map<string, Row[]>();
  for (const m of sessionModules(t)) {
    const key = `${m.Filiere}|${m.Semestre}`;
    if (!promos.has(key)) promos.set(key, []);
    promos.get(key)!.push(m);
  }
  const groups = new Map<string, Paper>();
  for (const [promo, modules] of promos) {
    modules.sort((a, b) => String(a.Code).localeCompare(String(b.Code), 'fr', { numeric: true }));
    modules.forEach((m, i) => {
      const morning = mornings.includes(yearOf(m.Semestre));
      const prof = String(m.Responsable ?? '');
      let key = paperKey(m);
      // Two modules of one promotion can never be one sitting, whatever their names.
      if (groups.get(key)?.promos.includes(promo)) key = String(m.ID);
      if (!groups.has(key)) groups.set(key, { modules: [], natural: [], promos: [], profs: [], turn: turns[morning ? 0 : 1] });
      const paper = groups.get(key)!;
      if (prof && !paper.profs.includes(prof)) paper.profs.push(prof);
      paper.modules.push(m);
      paper.natural.push(i);
      paper.promos.push(promo);
    });
  }

  // Starting point: give every paper a slot free for all its promotions, trying the natural one
  // first. Promotions can be completely full, so this needs backtracking, most constrained first.
  const papers: Paper[] = [];
  const at: number[] = []; // index of each paper's slot inside its half-day
  for (const turn of turns) {
    const todo = [...groups.values()].filter((p) => p.turn === turn);
    const chosen = colour(todo, turn);
    if (chosen) {
      todo.forEach((p, i) => { papers.push(p); at.push(chosen[i]); });
      continue;
    }
    // Impossible with shared papers (or too few slots): place module by module and report.
    const busy = new Set<string>();
    for (const p of todo) p.modules.forEach((m, i) => {
      const free = (x: number) => x < turn.length && !busy.has(`${p.promos[i]}|${x}`);
      const x = [p.natural[i], ...turn.keys()].find(free);
      if (x === undefined) return void conflicts.push({ module: String(m.ID), motif: 'Pas assez de créneaux dans la session' });
      busy.add(`${p.promos[i]}|${x}`);
      papers.push({ ...p, modules: [m], natural: [p.natural[i]], promos: [p.promos[i]] });
      at.push(x);
    });
  }

  const byProf = new Map<string, number[]>();
  papers.forEach((p, i) => {
    for (const prof of p.profs) {
      if (!byProf.has(prof)) byProf.set(prof, []);
      byProf.get(prof)!.push(i);
    }
  });
  const profCost = (prof: string): number => {
    let cost = 0;
    const taken = new Set<string>();
    const days = new Map<number, number>();
    for (const i of byProf.get(prof)!) {
      const slot = papers[i].turn[at[i]];
      if (taken.has(String(slot.ID)) || off.has(`${prof}|${slot.ID}`)) cost += CLASH;
      taken.add(String(slot.ID));
      days.set(Number(slot.Jour), (days.get(Number(slot.Jour)) ?? 0) + 1);
    }
    for (const n of days.values()) cost += DAY - TOGETHER * n * n;
    return cost;
  };
  // Students: nobody may have more than MAX_PER_DAY exams on one day.
  const paperOf = new Map<string, number>();
  papers.forEach((p, i) => p.modules.forEach((m) => paperOf.set(String(m.ID), i)));
  const people = studentGroups(t).map((g) => [...new Set(g.modules.flatMap((m) => paperOf.get(m) ?? []))]);
  const peopleOf = papers.map((): number[] => []);
  people.forEach((list, g) => list.forEach((i) => peopleOf[i].push(g)));
  const peopleCost = (g: number): number => {
    const days = new Map<number, number>();
    for (const i of people[g]) {
      const d = Number(papers[i].turn[at[i]].Jour);
      days.set(d, (days.get(d) ?? 0) + 1);
    }
    return [...days.values()].reduce((s, n) => s + Math.max(0, n - MAX_PER_DAY) * CLASH, 0);
  };
  // Prerequisites: a module and the modules it depends on (or that depend on it) sit on the same
  // day. The chain S1 → S3 → S5 puts the S1 and S5 exams in one slot and S3 in the matching
  // afternoon slot (CR1 → CR3).
  const modules = papers.flatMap((p, i) => p.modules.map((m) => ({ id: String(m.ID), paper: i })));
  const modIdx = new Map(modules.map((m, k) => [m.id, k]));
  const links = prereqLinks(t).filter(([a, b]) => modIdx.has(a) && modIdx.has(b)).map(([a, b]) => [modIdx.get(a)!, modIdx.get(b)!]);
  const related = modules.map((): number[] => []);
  const needs = modules.map((): number[] => []);
  const needed = modules.map((): number[] => []);
  for (const [a, b] of links) { related[a].push(b); related[b].push(a); needs[b].push(a); needed[a].push(b); }
  const chains = links.flatMap(([a, b]) => needed[b].map((c) => [a, c]));
  const dayOf = (k: number) => Number(papers[modules[k].paper].turn[at[modules[k].paper]].Jour);
  const linkCost = (k: number): number => {
    if (!related[k].length) return 0;
    const day = dayOf(k);
    const same = related[k].filter((o) => dayOf(o) === day);
    let cost = (same.length ? 0 : NO_LINK) + MISSING * (related[k].length - same.length);
    const pre = needs[k].filter((o) => dayOf(o) === day);
    if (pre.length && !pre.some((o) => at[modules[o].paper] === at[modules[k].paper])) cost += POSITION;
    return cost;
  };
  const chainCost = ([a, c]: number[]) => {
    const [pa, pc] = [papers[modules[a].paper], papers[modules[c].paper]];
    return pa.turn === pc.turn && at[modules[a].paper] !== at[modules[c].paper] ? CHAIN : 0;
  };
  const touched = papers.map((_, i) => {
    const mine = modules.flatMap((m, k) => (m.paper === i ? [k] : []));
    return {
      mods: [...new Set(mine.flatMap((k) => [k, ...related[k]]))],
      chains: chains.flatMap((c, n) => (mine.includes(c[0]) || mine.includes(c[1]) ? [n] : [])),
    };
  });
  const orderCost = (i: number) => papers[i].natural.reduce((sum, n) => sum + ORDER * Math.abs(at[i] - n), 0);
  const total = () => [...byProf.keys()].reduce((s, p) => s + profCost(p), 0) + people.reduce((s, _, g) => s + peopleCost(g), 0) + papers.reduce((s, _, i) => s + orderCost(i), 0)
    + modules.reduce((s, _, k) => s + linkCost(k), 0) + chains.reduce((s, c) => s + chainCost(c), 0);

  const neighbours = papers.map((p) =>
    papers.flatMap((q, j) => (q !== p && q.turn === p.turn && q.promos.some((x) => p.promos.includes(x)) ? [j] : [])));

  /** Exchanges two slots for every paper linked to `start` (Kempe chain), so no promotion ever clashes. */
  const chain = (start: number, other: number): number[] => {
    const from = at[start];
    const seen = new Set([start]);
    const queue = [start];
    for (const i of queue)
      for (const j of neighbours[i])
        if (!seen.has(j) && (at[j] === from || at[j] === other)) { seen.add(j); queue.push(j); }
    return queue;
  };

  const start = [...at];
  let best = [...at];
  let bestCost = total();
  const rnd = random(2027);
  const STEPS = 80_000;
  for (let run = 0; run < 12; run++) {
    (run ? best : start).forEach((v, i) => (at[i] = v)); // reheat the best so far
    let cost = total();
    for (let step = 0; step < STEPS && papers.length; step++) {
      const heat = 3000 * Math.pow(0.5 / 3000, step / STEPS);
      const i = Math.floor(rnd() * papers.length);
      const to = Math.floor(rnd() * papers[i].turn.length);
      const from = at[i];
      if (to === from) continue;
      const moved = chain(i, to);
      const profs = new Set(moved.flatMap((j) => papers[j].profs));
      const crowd = new Set(moved.flatMap((j) => peopleOf[j]));
      const mods = new Set(moved.flatMap((j) => touched[j].mods));
      const ties = new Set(moved.flatMap((j) => touched[j].chains));
      const local = () => [...mods].reduce((s, k) => s + linkCost(k), 0) + [...ties].reduce((s, n) => s + chainCost(chains[n]), 0) + [...profs].reduce((s, p) => s + profCost(p), 0) + [...crowd].reduce((s, g) => s + peopleCost(g), 0) + moved.reduce((s, j) => s + orderCost(j), 0);
      const exchange = () => moved.forEach((j) => (at[j] = at[j] === from ? to : from));
      const before = local();
      exchange();
      const delta = local() - before;
      if (delta > 0 && rnd() >= Math.exp(-delta / heat)) { exchange(); continue; }
      cost += delta;
      if (cost < bestCost) { bestCost = cost; best = [...at]; }
    }
  }

  const slotOf = new Map<string, string>();
  papers.forEach((p, i) => p.modules.forEach((m) => slotOf.set(String(m.ID), String(p.turn[best[i]].ID))));
  return { slotOf, conflicts };
}
