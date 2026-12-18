'use client';
// ExamPlan — created by Hicham Boudouch.

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useStore } from '@/components/shell';
import { sessionModules } from '@/lib/schema';

export default function Effectifs() {
  const { state, busy, send } = useStore();
  const { tables: t, conflicts } = state;
  const modules = sessionModules(t);
  const [filiere, setFiliere] = useState('GI');
  const [edits, setEdits] = useState<Record<string, string>>({});

  const current = t.Filieres.some((f) => f.ID === filiere) ? filiere : String(t.Filieres[0]?.ID ?? '');
  const mine = modules.filter((m) => m.Filiere === current);
  const semesters = [...new Set(mine.map((m) => Number(m.Semestre)))].sort();
  const changed = Object.keys(edits).length;

  const set = (ids: string[], value: string) => setEdits((e) => ({ ...e, ...Object.fromEntries(ids.map((id) => [id, value])) }));

  const save = async () => {
    const sizes = Object.fromEntries(Object.entries(edits).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]));
    if (await send('/api/effectifs', 'POST', { sizes })) setEdits({});
  };

  return (
    <>
      <div className="head">
        <div><h1>Effectifs</h1><p className="muted">Nombre d’étudiants par module. « Enregistrer et générer » recalcule tout le planning et les salles.</p></div>
        <button className="primary" disabled={busy} onClick={save}><Sparkles size={16} />{busy ? 'Calcul…' : `Enregistrer et générer${changed ? ` (${changed})` : ''}`}</button>
      </div>
      {conflicts.map((c) => <p key={c.module} className="alert error">{c.module} non placé : {c.motif}</p>)}
      <div className="tabs">
        {t.Filieres.map((f) => <button key={String(f.ID)} className={f.ID === current ? 'active' : ''} onClick={() => setFiliere(String(f.ID))}>{f.ID}</button>)}
      </div>
      <div className="grid wide">
        {semesters.map((s) => {
          const list = mine.filter((m) => Number(m.Semestre) === s);
          return (
            <div key={s} className="card">
              <div className="head">
                <h2>Semestre {s}</h2>
                <label className="row">Toute la promotion
                  <input type="number" min={1} style={{ width: 90 }} onChange={(e) => set(list.map((m) => String(m.ID)), e.target.value)} />
                </label>
              </div>
              <table>
                <thead><tr><th>Code</th><th>Module</th><th>Effectif</th></tr></thead>
                <tbody>
                  {list.map((m) => (
                    <tr key={String(m.ID)}>
                      <td><b>{m.Code}</b></td>
                      <td>{m.Intitule}</td>
                      <td><input type="number" min={1} style={{ width: 90 }} aria-label={`Effectif ${m.ID}`}
                        value={edits[String(m.ID)] ?? String(m.Effectif)} onChange={(e) => set([String(m.ID)], e.target.value)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </>
  );
}
