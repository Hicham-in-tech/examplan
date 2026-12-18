'use client';
// ExamPlan — created by Hicham Boudouch.

import { useState, type FormEvent } from 'react';
import { FileSpreadsheet, Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore } from '@/components/shell';
import { ImportDialog } from '@/components/import-dialog';
import { TABLES, slotLabel, type Col, type Row, type Tables } from '@/lib/schema';

const PAGE = 50;

function options(t: Tables, col: Col, row: Row): [string, string][] | null {
  if (col.type === 'enum') return col.options!.map((o) => [o, o]);
  if (col.type !== 'ref') return null;
  const name = col.ref === 'Ressource' ? (row.Type === 'Local' ? 'Locaux' : 'Professeurs') : col.ref!;
  return t[name].map((r) => {
    const id = String(r.ID);
    const label = name === 'Creneaux' ? slotLabel(t, id) : String(r.Nom ?? r.Intitule ?? '');
    return [id, `${id} — ${label}`];
  });
}

export default function Donnees() {
  const { state, busy, send } = useStore();
  const [name, setName] = useState(TABLES[1].name);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [importing, setImporting] = useState(false);
  const [edit, setEdit] = useState<{ index: number; row: Row }>();

  const def = TABLES.find((d) => d.name === name)!;
  const rows = state.tables[name];
  const found = rows.map((row, index) => ({ row, index }))
    .filter(({ row }) => Object.values(row).join(' ').toLowerCase().includes(query.toLowerCase()));
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const current = Math.min(page, pages - 1);

  const save = (next: Row[]) => send(`/api/table/${name}`, 'PUT', { rows: next });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = [...rows];
    if (edit!.index < 0) next.push(edit!.row);
    else next[edit!.index] = edit!.row;
    await save(next);
    setEdit(undefined);
  };

  return (
    <>
      <div className="head">
        <div><h1>Données</h1><p className="muted">{def.hint}</p></div>
        <div className="row">
          <input placeholder="Rechercher…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
          <button onClick={() => setImporting(true)}><FileSpreadsheet size={16} />Importer Excel</button>
          <button className="primary" onClick={() => setEdit({ index: -1, row: {} })}><Plus size={16} />Ajouter</button>
        </div>
      </div>
      <div className="tabs">
        {TABLES.map((d) => (
          <button key={d.name} className={d.name === name ? 'active' : ''} onClick={() => { setName(d.name); setQuery(''); setPage(0); }}>
            {d.label} <span className="badge">{state.tables[d.name].length}</span>
          </button>
        ))}
      </div>
      <div className="card flush">
        <table>
          <thead><tr>{def.columns.map((c) => <th key={c.key}>{c.label}</th>)}<th /></tr></thead>
          <tbody>
            {found.slice(current * PAGE, (current + 1) * PAGE).map(({ row, index }) => (
              <tr key={index}>
                {def.columns.map((c) => <td key={c.key}>{row[c.key]}</td>)}
                <td>
                  <div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                    <button className="icon" title="Modifier" onClick={() => setEdit({ index, row: { ...row } })}><Pencil size={15} /></button>
                    <button className="icon danger" title="Supprimer" disabled={busy}
                      onClick={() => confirm(`Supprimer « ${row[def.columns[0].key]} » ?`) && save(rows.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {!found.length && <tr><td colSpan={def.columns.length + 1} className="muted">Aucune ligne. Ajoutez-en une ou importez un classeur.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="row">
          <button disabled={current === 0} onClick={() => setPage(current - 1)}>Précédent</button>
          <span className="muted">Page {current + 1} / {pages}</span>
          <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Suivant</button>
        </div>
      )}
      {importing && <ImportDialog name={name} label={def.label} onClose={() => setImporting(false)} />}
      {edit && (
        <div className="overlay">
          <form className="card modal" onSubmit={submit}>
            <h2>{edit.index < 0 ? 'Ajouter' : 'Modifier'} — {def.label}</h2>
            {def.columns.map((c) => {
              const list = options(state.tables, c, edit.row);
              const value = String(edit.row[c.key] ?? '');
              const set = (v: string) => setEdit({ ...edit, row: { ...edit.row, [c.key]: v } });
              return (
                <label key={c.key} className="field">{c.label}{c.required && ' *'}
                  {list ? (
                    <select required={c.required} value={value} onChange={(e) => set(e.target.value)}>
                      <option value="">—</option>
                      {list.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                    </select>
                  ) : (
                    <input required={c.required} value={value} onChange={(e) => set(e.target.value)}
                      type={c.type === 'int' ? 'number' : c.type === 'time' || c.type === 'date' ? c.type : 'text'} min={c.type === 'int' ? 0 : undefined} />
                  )}
                </label>
              );
            })}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setEdit(undefined)}>Annuler</button>
              <button className="primary" disabled={busy}>Enregistrer dans Excel</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
