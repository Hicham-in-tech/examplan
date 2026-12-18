'use client';
// ExamPlan — created by Hicham Boudouch.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CircleSlash, Lightbulb, Redo2, Sparkles, TriangleAlert, Undo2, Wrench, X, XCircle } from 'lucide-react';
import { useStore } from '@/components/shell';
import { evaluate, summary, type Rule } from '@/lib/rules';
import { seatsOf } from '@/lib/select';
import { dayLabel, paperKey, sessionModules, slotLabel, type Exam, type Row } from '@/lib/schema';

const HUES = [142, 205, 35, 275, 345, 175, 55, 230];
const HISTORY_KEY = 'examplan-history';
const HISTORY_MAX = 25;

interface Action { label: string; run: () => void }
interface Toast { id: number; tone: 'ok' | 'warn' | 'bad'; title: string; lines: string[]; actions: Action[] }
interface History { past: Exam[][]; future: Exam[][] }
let toastId = 0;

const Mark = ({ ok }: { ok: boolean | null }) =>
  ok === null ? <CircleSlash size={15} className="m-na" /> : ok ? <CheckCircle2 size={15} className="m-ok" /> : <XCircle size={15} className="m-bad" />;

function RuleList({ rules }: { rules: Rule[] }) {
  return (
    <ul className="rules">
      {rules.map((r) => (
        <li key={r.id} className={r.ok === false ? 'broken' : ''}>
          <Mark ok={r.ok} />
          <span>{r.label}{r.hard && <em> · impératif</em>}{r.detail && <small>{r.detail}</small>}</span>
        </li>
      ))}
    </ul>
  );
}

/** Hover card. It follows the mouse on its own, so moving the mouse never re-renders the planning. */
function Tip({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = (px: number, py: number) => {
      const el = box.current;
      if (!el) return;
      const left = px + 18 + el.offsetWidth > window.innerWidth - 8 ? px - el.offsetWidth - 18 : px + 18;
      const top = Math.max(8, Math.min(py + 18, window.innerHeight - el.offsetHeight - 8));
      el.style.transform = `translate(${Math.max(8, left)}px, ${top}px)`;
    };
    place(x, y);
    const move = (e: MouseEvent) => place(e.clientX, e.clientY);
    window.addEventListener('mousemove', move, { passive: true });
    return () => window.removeEventListener('mousemove', move);
  }, [x, y]);
  return <div ref={box} className="tip">{children}</div>;
}

interface Handlers {
  open: (module: string) => void;
  dragStart: (module: string) => void;
  dragEnd: () => void;
  enter: (module: string, x: number, y: number) => void;
  leave: () => void;
}

interface ChipProps { exam: Exam; code: string; title: string; prof: string; rooms: string; hue: number; bad: boolean; dragged: boolean; locked: boolean; on: Handlers }

/** One exam. Memoised: during a drag only the dragged chip changes, the other 100 are not redrawn. */
const Chip = memo(function Chip({ exam, code, title, prof, rooms, hue, bad, dragged, locked, on }: ChipProps) {
  return (
    <div draggable={!locked} className={`chip ${bad ? 'bad' : ''} ${dragged ? 'dragged' : ''}`}
      onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', exam.module); on.dragStart(exam.module); }}
      onDragEnd={on.dragEnd}
      onClick={() => on.open(exam.module)}
      onMouseEnter={(ev) => on.enter(exam.module, ev.clientX, ev.clientY)}
      onMouseLeave={on.leave}
      style={{ '--h': hue } as React.CSSProperties}>
      <b>{code}</b> {title}
      <span className="prof">{prof}</span>
      <span className="muted">{rooms}</span>
    </div>
  );
});

export default function Planning() {
  const { state, busy, send } = useStore();
  const { tables: t, issues } = state;
  const [filter, setFilter] = useState({ filiere: '', semestre: '', prof: '', local: '' });
  const [selected, setSelected] = useState<string>();
  const [target, setTarget] = useState('');
  const [start, setStart] = useState('');
  const [dragging, setDragging] = useState<string>();
  const [over, setOver] = useState<string>();
  const [hover, setHover] = useState<{ module: string; x: number; y: number }>();
  const [toasts, setToasts] = useState<Toast[]>([]);
  // The screen shows the move at once; the Excel file is written behind it.
  const [shadow, setShadow] = useState<Exam[] | null>(null);
  const [counts, setCounts] = useState({ past: 0, future: 0 });
  const hist = useRef<History>({ past: [], future: [] });
  const dragRef = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const exams = shadow ?? state.exams;
  const view = useMemo(() => ({ ...state, exams }), [state, exams]);
  const modules = useMemo(() => new Map(t.Modules.map((m) => [String(m.ID), m])), [t.Modules]);
  const nameOf = useCallback((rows: Row[], id: string) => String(rows.find((r) => r.ID === id)?.Nom ?? id), []);
  const hue = (filiere: string) => HUES[Math.max(0, t.Filieres.findIndex((f) => f.ID === filiere)) % HUES.length];
  const bad = useMemo(() => new Set(issues.filter((i) => i.level === 'error').map((i) => i.module)), [issues]);
  const orderedSlots = useMemo(() => [...t.Creneaux].sort((a, b) => Number(a.Jour) - Number(b.Jour) || String(a.Debut).localeCompare(String(b.Debut))), [t.Creneaux]);
  const short = (id: string) => {
    const c = t.Creneaux.find((r) => r.ID === id);
    return c ? `${dayLabel(t, Number(c.Jour)).split(' ').slice(0, 2).join(' ')} ${c.Debut}` : id;
  };

  const stats = useMemo(() => summary(view), [view]);
  const failing = stats.reduce((n, s) => n + (s.hard ? s.fail : 0), 0); // soft rules are best effort: they never trigger a repair
  const broken = useMemo(() => new Set(exams.filter((e) => evaluate(view, e.module).some((r) => r.ok === false && r.hard)).map((e) => e.module)), [view, exams]);
  // What dropping the dragged exam in each slot would break.
  const preview = useMemo(() => {
    if (!dragging) return new Map<string, Rule[]>();
    return new Map(t.Creneaux.map((c) => [String(c.ID), evaluate(view, dragging, String(c.ID)).filter((r) => r.ok === false)]));
  }, [dragging, view, t.Creneaux]);

  /** Slots where this exam would break nothing, nearest to its current slot first. */
  const propose = (module: string, avoid?: string) => {
    const now = orderedSlots.findIndex((c) => c.ID === exams.find((e) => e.module === module)?.creneau);
    return orderedSlots.map((c, i) => ({ c, d: Math.abs(i - Math.max(now, 0)) }))
      .filter(({ c }) => c.ID !== avoid && evaluate(view, module, String(c.ID)).every((r) => r.ok !== false))
      .sort((a, b) => a.d - b.d).map(({ c }) => String(c.ID));
  };

  const tip = useMemo(() => {
    if (!hover) return undefined;
    const rules = evaluate(view, hover.module);
    return { rules, advice: rules.some((r) => r.ok === false) ? propose(hover.module).slice(0, 3) : [] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, view]);

  const match = (e: Exam) => {
    const m = modules.get(e.module);
    return !!m && (!filter.filiere || m.Filiere === filter.filiere)
      && (!filter.semestre || String(m.Semestre) === filter.semestre)
      && (!filter.local || e.rooms.some((r) => r.local === filter.local))
      && (!filter.prof || m.Responsable === filter.prof || e.rooms.some((r) => r.profs.includes(filter.prof)));
  };
  const shown = exams.filter(match);
  const days = [...new Set(t.Creneaux.map((c) => Number(c.Jour)))].sort((a, b) => a - b);
  const times = [...new Set(t.Creneaux.map((c) => `${c.Debut}–${c.Fin}`))].sort();
  const unplanned = sessionModules(t).filter((m) => !exams.some((e) => e.module === m.ID));
  const exam = exams.find((e) => e.module === selected);
  const slotAt = (day: number, time: string) => t.Creneaux.find((c) => Number(c.Jour) === day && `${c.Debut}–${c.Fin}` === time);
  const post = (body: object) => send('/api/planning', 'POST', body);

  const notify = (tone: Toast['tone'], title: string, lines: string[] = [], actions: Action[] = []) => {
    const id = ++toastId;
    setToasts((l) => [...l.slice(-2), { id, tone, title, lines, actions }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), tone === 'ok' ? 5000 : actions.length ? 20000 : 12000);
  };

  // ---- history (Undo / Redo), kept for the browser session -------------------------------------
  const saveHistory = () => {
    const h = hist.current;
    h.past = h.past.slice(-HISTORY_MAX);
    h.future = h.future.slice(-HISTORY_MAX);
    try { sessionStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch { /* storage full: keep in memory only */ }
    setCounts({ past: h.past.length, future: h.future.length });
  };
  const remember = (before: Exam[]) => { hist.current.past.push(before); hist.current.future = []; saveHistory(); };
  useEffect(() => {
    try { const h = JSON.parse(sessionStorage.getItem(HISTORY_KEY) ?? 'null'); if (h?.past) hist.current = h; } catch { /* none */ }
    setCounts({ past: hist.current.past.length, future: hist.current.future.length });
  }, []);

  /** Shows `optimistic` immediately, writes the workbook, then drops the temporary view. */
  const run = async (optimistic: Exam[] | null, body: object) => {
    if (optimistic) setShadow(optimistic);
    const ok = await post(body);
    setShadow(null);
    return ok;
  };

  const move = async (module: string, creneau: string) => {
    const before = exams;
    if (before.find((e) => e.module === module)?.creneau === creneau) return;
    const group = sessionModules(t).filter((m) => paperKey(m) === paperKey(modules.get(module)!)).map((m) => String(m.ID));
    const broke = evaluate(view, module, creneau).filter((r) => r.ok === false);
    const advice = broke.length ? propose(module, creneau).slice(0, 3) : [];
    const optimistic = [
      ...before.filter((e) => !group.includes(e.module)),
      ...group.map((id) => ({ ...(before.find((e) => e.module === id) ?? { module: id, rooms: [] }), creneau })),
    ];
    remember(before);
    const ok = await run(optimistic, { action: 'move', module, creneau });
    if (!ok) {
      hist.current.past.pop();
      saveHistory();
      return notify('bad', `${module} : déplacement refusé`, ['Voir le message d’erreur en haut de la page.']);
    }
    const where = `${modules.get(module)?.Intitule} → ${short(creneau)}${group.length > 1 ? ` (${group.length} filières ensemble)` : ''}`;
    if (!broke.length) return notify('ok', 'Déplacé : toutes les règles sont respectées', [where], [{ label: 'Annuler', run: () => latest.current.undo() }]);
    notify(broke.some((r) => r.hard) ? 'bad' : 'warn', `Déplacé, mais ${broke.length} règle(s) non respectée(s)`,
      [where, ...broke.map((r) => `✗ ${r.label}${r.detail ? ` — ${r.detail}` : ''}`)],
      [{ label: '↩ Annuler', run: () => latest.current.undo() },
        ...advice.map((id) => ({ label: `Proposition : ${short(id)}`, run: () => latest.current.move(module, id) }))]);
  };

  const undo = async () => {
    const h = hist.current;
    if (busy || !h.past.length) return;
    const previous = h.past.pop()!;
    h.future.push(exams);
    saveHistory();
    if (await run(previous, { action: 'restore', exams: previous })) notify('ok', 'Action annulée');
    else { h.past.push(previous); h.future.pop(); saveHistory(); notify('bad', 'Impossible d’annuler', ['Voir le message d’erreur en haut de la page.']); }
  };
  const redo = async () => {
    const h = hist.current;
    if (busy || !h.future.length) return;
    const next = h.future.pop()!;
    h.past.push(exams);
    saveHistory();
    if (await run(next, { action: 'restore', exams: next })) notify('ok', 'Action rétablie');
    else { h.future.push(next); h.past.pop(); saveHistory(); notify('bad', 'Impossible de rétablir'); }
  };
  const regenerate = async (message: string) => {
    if (exams.length && !confirm(message)) return;
    remember(exams);
    if (await run(null, { action: 'generate' })) notify('ok', 'Planning regénéré', ['Toutes les règles sont recalculées. Vous pouvez revenir en arrière avec « Annuler ».']);
    else { hist.current.past.pop(); saveHistory(); }
  };

  // Handlers always see the latest state, so the chips can be memoised.
  const latest = useRef({ move, undo, redo, open: (_: string) => {} });
  const open = (module: string) => { setSelected(module); setTarget(exams.find((e) => e.module === module)?.creneau ?? ''); };
  latest.current = { move, undo, redo, open };

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || !(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); latest.current.undo(); }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); latest.current.redo(); }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);

  const on = useMemo<Handlers>(() => ({
    open: (m) => latest.current.open(m),
    dragStart: (m) => {
      dragRef.current = m;
      clearTimeout(timer.current);
      // Changing the page inside the dragstart event can cancel the drag in some browsers.
      setTimeout(() => { setHover(undefined); setDragging(m); }, 0);
    },
    dragEnd: () => { dragRef.current = undefined; setDragging(undefined); setOver(undefined); },
    enter: (m, x, y) => { clearTimeout(timer.current); timer.current = setTimeout(() => setHover({ module: m, x, y }), 260); },
    leave: () => { clearTimeout(timer.current); setHover(undefined); },
  }), []);

  const select = (key: keyof typeof filter, label: string, list: [string, string][]) => (
    <select value={filter[key]} onChange={(e) => setFilter({ ...filter, [key]: e.target.value })}>
      <option value="">{label}</option>
      {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  const advice = selected ? propose(selected).slice(0, 6) : [];

  return (
    <>
      <div className="head">
        <div><h1>Planning</h1><p className="muted">Glissez un examen vers un autre créneau. Survolez-le pour voir les règles. Ctrl+Z annule.</p></div>
        <div className="row">
          {busy && <span className="saving">Enregistrement…</span>}
          <button disabled={busy || !counts.past} onClick={undo} title="Annuler le dernier changement (Ctrl+Z)"><Undo2 size={16} />Annuler{counts.past ? ` (${counts.past})` : ''}</button>
          <button disabled={busy || !counts.future} onClick={redo} title="Rétablir (Ctrl+Y)"><Redo2 size={16} />Rétablir{counts.future ? ` (${counts.future})` : ''}</button>
          <button disabled={busy || !exams.length} onClick={async () => {
            if (!confirm('Effacer tout le planning ? Vous pourrez annuler.')) return;
            remember(exams);
            if (!(await run(null, { action: 'clear' }))) { hist.current.past.pop(); saveHistory(); }
          }}>Effacer</button>
          <button className="primary" disabled={busy}
            onClick={() => regenerate('Regénérer remplace le planning actuel, déplacements manuels compris (vous pourrez annuler). Continuer ?')}>
            <Sparkles size={16} />{busy ? 'Calcul…' : 'Générer le planning'}
          </button>
        </div>
      </div>

      {exams.length > 0 && failing > 0 && (
        <div className="alert warning row repair">
          <TriangleAlert size={18} />
          <span><b>{failing} règle(s) non respectée(s)</b> dans le planning actuel (voir en rouge ci-dessous).</span>
          <span style={{ flex: 1 }} />
          <button className="primary" disabled={busy} onClick={() => regenerate('Réparer = recalculer tout le planning avec toutes les règles. Les déplacements manuels seront remplacés (vous pourrez annuler). Continuer ?')}>
            <Wrench size={16} />Réparer le planning
          </button>
        </div>
      )}

      {exams.length > 0 && (
        <div className="card ruleboard">
          {stats.map((s) => (
            <div key={s.id} className={`rule ${!s.checked ? 'na' : s.fail ? 'fail' : 'pass'}`} title={s.sample.length ? `Ex. : ${s.sample.join(', ')}` : s.label}>
              <Mark ok={!s.checked ? null : s.fail === 0} />
              <div>
                <b>{!s.checked ? 'non vérifié' : s.fail ? `${s.fail} examen(s) en défaut` : `${s.total}/${s.total} respectés`}</b>
                <span>{s.label}{s.hard && <em> · impératif</em>}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card row">
        {select('filiere', 'Toutes les filières', t.Filieres.map((f) => [String(f.ID), String(f.Nom)]))}
        {select('semestre', 'Tous les semestres', [...new Set(t.Modules.map((m) => String(m.Semestre)))].sort().map((s) => [s, `Semestre ${s}`]))}
        {select('prof', 'Tous les professeurs', t.Professeurs.map((p) => [String(p.ID), String(p.Nom)]))}
        {select('local', 'Tous les locaux', t.Locaux.map((l) => [String(l.ID), String(l.Nom)]))}
        <span style={{ flex: 1 }} />
        <label className="row">Début de session <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <button disabled={busy || !start} onClick={async () => {
          if (await post({ action: 'calendar', start })) { hist.current = { past: [], future: [] }; saveHistory(); }
        }}>Refaire le calendrier</button>
      </div>
      {unplanned.length > 0 && exams.length > 0 && (
        <div className="alert warning row">
          <b>{unplanned.length} module(s) non planifié(s) :</b>
          {unplanned.map((m) => <button key={String(m.ID)} onClick={() => open(String(m.ID))}>{m.ID}</button>)}
        </div>
      )}

      <div className="card flush">
        <table className="calendar" style={{ minWidth: 100 + days.length * 230 }}>
          <thead><tr><th>Horaire</th>{days.map((d) => <th key={d}>{dayLabel(t, d)}</th>)}</tr></thead>
          <tbody>
            {times.map((time) => (
              <tr key={time}>
                <td><b>{time}</b></td>
                {days.map((day) => {
                  const slot = slotAt(day, time);
                  if (!slot) return <td key={day} className="closed">—</td>;
                  const id = String(slot.ID);
                  const problems = preview.get(id) ?? [];
                  const zone = !dragging ? '' : id === exams.find((e) => e.module === dragging)?.creneau ? 'here'
                    : !problems.length ? 'ok' : problems.some((r) => r.hard) ? 'bad' : 'warn';
                  return (
                    <td key={day} className={`drop ${zone} ${over === id && dragging ? 'over' : ''}`}
                      onDragOver={(e) => { if (dragRef.current) { e.preventDefault(); setOver(id); } }}
                      onDragLeave={() => setOver((o) => (o === id ? undefined : o))}
                      onDrop={(e) => {
                        e.preventDefault();
                        const m = dragRef.current ?? e.dataTransfer.getData('text/plain');
                        dragRef.current = undefined; setDragging(undefined); setOver(undefined);
                        if (m) move(m, id);
                      }}>
                      {dragging && zone && zone !== 'here' && (
                        <div className="verdict">
                          {zone === 'ok' ? '✓ toutes les règles' : `✗ ${problems.length} règle(s)`}
                          {over === id && problems.map((r) => <small key={r.id}>{r.label}</small>)}
                        </div>
                      )}
                      {shown.filter((e) => e.creneau === id).map((e) => {
                        const m = modules.get(e.module)!;
                        return (
                          <Chip key={e.module} exam={e} code={e.module} title={String(m.Intitule)}
                            prof={m.Responsable ? nameOf(t.Professeurs, String(m.Responsable)) : 'Responsable ?'}
                            rooms={e.rooms.map((r) => nameOf(t.Locaux, r.local)).join(', ') + (m.Note ? ` · ${m.Note}` : '')}
                            hue={hue(String(m.Filiere))} bad={bad.has(e.module) || broken.has(e.module)}
                            dragged={dragging === e.module} locked={busy} on={on} />
                        );
                      })}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hover && !dragging && tip && (
        <Tip x={hover.x} y={hover.y}>
          <b>{hover.module} — {modules.get(hover.module)?.Intitule}</b>
          <p className="muted">
            {tip.rules.filter((r) => r.ok).length}/{tip.rules.filter((r) => r.ok !== null).length} règles respectées
            {' · '}{nameOf(t.Professeurs, String(modules.get(hover.module)?.Responsable))}
          </p>
          <RuleList rules={tip.rules} />
          {tip.advice.length > 0 && <p className="advice"><Lightbulb size={14} /> Créneaux conseillés : {tip.advice.map(short).join(' · ')}</p>}
        </Tip>
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.tone}`}>
            <div className="row"><TriangleAlert size={16} /><b>{x.title}</b><span style={{ flex: 1 }} />
              <button className="plain" aria-label="Fermer" onClick={() => setToasts((l) => l.filter((y) => y.id !== x.id))}><X size={14} /></button></div>
            {x.lines.map((l) => <p key={l}>{l}</p>)}
            {x.actions.length > 0 && (
              <div className="acts">
                {x.actions.map((a) => (
                  <button key={a.label} onClick={() => { setToasts((l) => l.filter((y) => y.id !== x.id)); a.run(); }}>{a.label}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {selected && (
        <div className="overlay" onClick={() => setSelected(undefined)}>
          <div className="card modal" onClick={(e) => e.stopPropagation()}>
            <h2>{selected} — {modules.get(selected)?.Intitule}</h2>
            <p className="muted">
              {nameOf(t.Filieres, String(modules.get(selected)?.Filiere))} · S{modules.get(selected)?.Semestre} · responsable : {nameOf(t.Professeurs, String(modules.get(selected)?.Responsable))}
              <br />{exam ? slotLabel(t, exam.creneau) : 'Non planifié'}
            </p>
            {exam && <RuleList rules={evaluate(view, selected)} />}
            {exam && (
              <table>
                <thead><tr><th>Local</th><th>Places</th><th>Surveillants</th></tr></thead>
                <tbody>{exam.rooms.map((r) => <tr key={r.local}><td>{nameOf(t.Locaux, r.local)}</td><td>{r.effectif}</td><td>{seatsOf(r.profs, (p) => nameOf(t.Professeurs, p)).map((x) => x.name.replace(' : ', '')).join(', ')}</td></tr>)}</tbody>
              </table>
            )}
            <div>
              <p className="muted"><Lightbulb size={14} /> Créneaux conseillés (aucune règle cassée)</p>
              <div className="row">
                {advice.length ? advice.map((id) => (
                  <button key={id} className={target === id ? 'primary' : ''} onClick={() => setTarget(id)}>{id === exam?.creneau ? `${short(id)} (actuel)` : short(id)}</button>
                )) : <span className="muted">Aucun créneau sans conflit : le planning est complet.</span>}
              </div>
            </div>
            <label className="field">{exam ? 'Déplacer vers' : 'Placer sur'}
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Choisir un créneau</option>
                {t.Creneaux.map((c) => <option key={String(c.ID)} value={String(c.ID)}>{slotLabel(t, String(c.ID))}</option>)}
              </select>
            </label>
            {target && target !== exam?.creneau && evaluate(view, selected, target).some((r) => r.ok === false) && (
              <div className="alert warning">
                À cet endroit : {evaluate(view, selected, target).filter((r) => r.ok === false).map((r) => r.label).join(' ; ')}
              </div>
            )}
            <div className="row">
              <button className="primary" disabled={busy || !target || target === exam?.creneau}
                onClick={async () => { const m = selected; setSelected(undefined); await move(m, target); }}>Valider</button>
              {exam && <>
                <button className="danger" disabled={busy} onClick={async () => {
                  const module = selected;
                  remember(exams);
                  setSelected(undefined);
                  if (!(await run(exams.filter((e) => e.module !== module), { action: 'remove', module }))) { hist.current.past.pop(); saveHistory(); }
                }}>Retirer</button>
                <a className="btn" target="_blank" href={`/api/pdf/pv?module=${encodeURIComponent(selected)}`}>PV</a>
                <a className="btn" target="_blank" href={`/api/pdf/emargement?module=${encodeURIComponent(selected)}`}>Émargement</a>
                <a className="btn" target="_blank" href={`/api/pdf/affichage?module=${encodeURIComponent(selected)}`}>Affichage</a>
              </>}
              <button onClick={() => setSelected(undefined)}>Fermer</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
