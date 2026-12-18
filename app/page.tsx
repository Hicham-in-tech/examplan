'use client';
// ExamPlan — created by Hicham Boudouch.

import Link from 'next/link';
import { useStore } from '@/components/shell';
import { sessionModules } from '@/lib/schema';

export default function Dashboard() {
  const { state } = useStore();
  const { tables: t, exams, issues, conflicts } = state;
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning' && !i.module);
  const due = sessionModules(t);
  const pct = due.length ? Math.round((exams.length / due.length) * 100) : 0;
  
  const stats = [
    ['Modules de la session', due.length],
    ['Examens planifiés', exams.length],
    ['Professeurs', t.Professeurs.length],
    ['Locaux', t.Locaux.length],
    ['Créneaux', t.Creneaux.length],
    ['Étudiants', t.Etudiants.length],
  ] as const;

  return (
    <>
      <div className="head">
        <div><h1>Tableau de bord</h1><p className="muted">Base de données : {state.path}</p></div>
        <Link className="btn primary" href="/planning">Ouvrir le planning</Link>
      </div>
      <div className="grid">
        {stats.map(([label, value]) => <div key={label} className="card stat"><span className="muted">{label}</span><b>{value}</b></div>)}
      </div>
      <div className="card">
        <div className="head"><h2>Avancement de la session</h2><span className="badge">{pct} %</span></div>
        <p className="muted">{exams.length} examens placés sur {due.length}</p>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="grid wide">
        <div className="card">
          <h2>Contrôle du planning</h2>
          {!exams.length ? <p className="muted">Aucun planning généré pour le moment.</p>
            : !errors.length ? <p className="alert">Aucun conflit détecté.</p>
              : <>{errors.slice(0, 8).map((i) => <p key={i.message} className="alert error">{i.message}</p>)}{errors.length > 8 && <p className="muted">… et {errors.length - 8} autres.</p>}</>}
          {warnings.map((i) => <p key={i.message} className="alert warning">{i.message}</p>)}
          {conflicts.map((c) => <p key={c.module} className="alert warning">{c.module} non placé : {c.motif}</p>)}
        </div>
        <div className="card">
          <h2>Modules par filière</h2>
          {t.Filieres.map((f) => {
            const mine = due.filter((m) => m.Filiere === f.ID);
            const done = mine.filter((m) => exams.some((e) => e.module === m.ID)).length;
            return (
              <div key={String(f.ID)}>
                <div className="head"><span>{f.Nom}</span><span className="muted">{done}/{mine.length}</span></div>
                <div className="bar"><i style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%` }} /></div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
