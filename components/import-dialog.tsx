'use client';
// ExamPlan — created by Hicham Boudouch.
import { useState } from 'react';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useStore } from '@/components/shell';

interface Report { added: number; updated: number; skipped: string[]; errors: string[]; applied: boolean; read: number; error?: string }

const MODES: [string, string, string][] = [
  ['add', 'Ajouter', 'Ajoute les lignes nouvelles. Celles qui existent déjà sont ignorées.'],
  ['update', 'Mettre à jour / corriger', 'Modifie les lignes existantes (par ID). Cellule vide = valeur conservée : une colonne suffit pour corriger.'],
  ['upsert', 'Ajouter + mettre à jour', 'Ajoute les nouvelles et met à jour les existantes.'],
  ['replace', 'Remplacer la table', 'Le fichier remplace tout le contenu de cette table.'],
];

export function ImportDialog({ name, label, onClose }: { name: string; label: string; onClose: () => void }) {
  const { reload } = useStore();
  const [mode, setMode] = useState('add');
  const [upload, setUpload] = useState<File>();
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);

  const run = async (apply: boolean) => {
    if (apply && mode === 'replace' && !confirm(`Remplacer tout le contenu de « ${label} » ? Une sauvegarde est créée.`)) return;
    setBusy(true);
    const form = new FormData();
    form.set('file', upload!); form.set('mode', mode);
    if (apply) form.set('apply', '1');
    const res = await fetch(`/api/import-table/${name}`, { method: 'POST', body: form });
    const body = await res.json().catch(() => ({ error: 'Réponse illisible du serveur' }));
    setReport(res.ok ? body : { added: 0, updated: 0, skipped: [], errors: [body.error], applied: false, read: 0 });
    if (apply && res.ok && !body.errors.length) await reload();
    setBusy(false);
  };
  const ok = report && !report.errors.length;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>Importer par Excel — {label}</h2>
          <button className="icon" onClick={onClose} title="Fermer"><X size={16} /></button>
        </div>
        <p className="muted">1. Téléchargez le modèle, 2. remplissez-le, 3. choisissez le mode et le fichier.</p>
        <div className="row">
          <a className="btn" href={`/api/template/${name}`}><Download size={16} />Installer le modèle « {label} »</a>
          <a className="btn" href="/api/template/all"><FileSpreadsheet size={16} />Modèle complet (toutes les tables)</a>
        </div>
        <div className="modes">
          {MODES.map(([v, title, text]) => (
            <label key={v} className={`mode${mode === v ? ' on' : ''}`}>
              <input type="radio" name="mode" checked={mode === v} onChange={() => { setMode(v); setReport(undefined); }} />
              <span><b>{title}</b><br /><span className="muted">{text}</span></span>
            </label>
          ))}
        </div>
        <div className="row">
          <input type="file" accept=".xlsx,.xlsm" onChange={(e) => { setUpload(e.target.files?.[0]); setReport(undefined); }} />
          <button disabled={!upload || busy} onClick={() => run(false)}><Upload size={16} />Vérifier</button>
          {ok && !report.applied && <button className="primary" disabled={busy || (!report.added && !report.updated && mode !== 'replace')} onClick={() => run(true)}>Appliquer</button>}
        </div>
        {report?.applied && ok && <p className="alert">Import terminé : {report.added} ajoutée(s), {report.updated} mise(s) à jour.</p>}
        {report && !report.applied && ok && <p className="alert">Fichier valide ({report.read} ligne(s) lue(s)) : {report.added} à ajouter, {report.updated} à mettre à jour.</p>}
        {report?.errors.map((e) => <p key={e} className="alert error">{e}</p>)}
        {report?.skipped.slice(0, 8).map((e) => <p key={e} className="muted">{e}</p>)}
      </div>
    </div>
  );
}
