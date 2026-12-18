'use client';
// ExamPlan — created by Hicham Boudouch.

import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useStore } from '@/components/shell';

interface Report { errors: string[]; counts: Record<string, number>; applied: boolean; error?: string }

const EXPORTS = [
  ['xlsx', 'Classeur Excel', 'Copie complète de la base, avec le planning.'],
  ['sql', 'Script MySQL', 'Tables et données pour alimenter votre plateforme. Remplace les tables existantes.'],
  ['json', 'JSON', 'Format d’échange pour une API ou un autre outil.'],
];

export default function Echanges() {
  const { reload } = useStore();
  const [upload, setUpload] = useState<File>();
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);

  const run = async (apply: boolean) => {
    if (apply && !confirm('Remplacer toute la base par ce fichier ? Une sauvegarde de la base actuelle sera créée.')) return;
    setBusy(true);
    const form = new FormData();
    form.set('file', upload!);
    if (apply) form.set('apply', '1');
    const res = await fetch('/api/import', { method: 'POST', body: form });
    const body = await res.json().catch(() => ({ error: 'Réponse illisible du serveur' }));
    setReport(res.ok ? body : { errors: [body.error], counts: {}, applied: false });
    await reload();
    setBusy(false);
  };

  return (
    <>
      <div className="head"><div><h1>Import / Export</h1><p className="muted">Le classeur Excel reste la source des données ; tout peut en entrer et en sortir.</p></div></div>
      <div className="card">
        <h2>Exporter</h2>
        <div className="grid wide">
          {EXPORTS.map(([format, title, text]) => (
            <div key={format}>
              <p><b>{title}</b><br /><span className="muted">{text}</span></p>
              <a className="btn primary" href={`/api/export/${format}`}><Download size={16} />Télécharger</a>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h2>Importer un classeur</h2>
        <p><a className="btn" href="/api/template/all"><Download size={16} />Installer le modèle complet (toutes les tables)</a></p>
        <p className="muted">Fichier .xlsx ou .xlsm avec les mêmes feuilles. Il est d’abord vérifié ; rien ne change avant votre confirmation.</p>
        <div className="row">
          <input type="file" accept=".xlsx,.xlsm" onChange={(e) => { setUpload(e.target.files?.[0]); setReport(undefined); }} />
          <button disabled={!upload || busy} onClick={() => run(false)}><Upload size={16} />Vérifier</button>
          {report && !report.errors.length && !report.applied && <button className="primary" disabled={busy} onClick={() => run(true)}>Remplacer la base</button>}
        </div>
        {report?.applied && <p className="alert">Import terminé.</p>}
        {report?.errors.map((e) => <p key={e} className="alert error">{e}</p>)}
        {report && !report.errors.length && !report.applied && (
          <p className="alert">Fichier valide — {Object.entries(report.counts).map(([k, v]) => `${k} : ${v}`).join(' · ')}</p>
        )}
      </div>
    </>
  );
}
