'use client';
// ExamPlan — created by Hicham Boudouch.

import { useState } from 'react';
import { Download, Eye } from 'lucide-react';
import { useStore } from '@/components/shell';
import { slotLabel } from '@/lib/schema';

type Key = 'filiere' | 'semestre' | 'prof' | 'local' | 'module' | 'slot' | 'date';

// Kept in the same order as PDF_TYPES in lib/pdf.ts, with the filters that make sense for each.
const EXCEL: [string, string, string, Key[]][] = [
  ['ancien', 'Old design output (Excel)', 'L’ancien modèle du calendrier : une simple liste (jour, début, fin, filière, module, intitulé, effectif, responsable), une ligne par examen.', ['filiere', 'semestre', 'prof']],
  ['couleurs', 'Planning en couleurs (Excel)', 'Le planning de l’écran avec légende (fond = filière, trait = semestre) et le tableau des professeurs : jours de présence et nombre de jours.', ['filiere', 'prof']],
  ['calendrier', 'Calendrier complet (Excel)', 'Grille générale, une feuille par filière et la feuille de surveillance.', ['filiere', 'semestre', 'date']],
  ['professeurs', 'Calendriers des professeurs (Excel)', 'Une synthèse puis une feuille par professeur.', ['prof', 'filiere']],
  ['pv', 'Procès-verbaux (Excel)', 'Une feuille A4 prête à imprimer par examen et par salle.', ['filiere', 'semestre', 'date', 'slot', 'local', 'module']],
];

const DOCS: [string, string, string, Key[]][] = [
  ['calendrier', 'Calendrier des examens', 'Une page par jour : créneaux × filières.', ['filiere', 'semestre', 'date', 'prof', 'local']],
  ['planning', 'Planning détaillé', 'Liste complète : date, horaire, salles, responsable.', ['filiere', 'semestre', 'prof', 'local']],
  ['affichage', 'Affichage des salles', 'Une affiche par salle et par examen, à coller sur la porte.', ['filiere', 'semestre', 'date', 'slot', 'local', 'module']],
  ['pv', 'Procès-verbaux (PV)', 'Un PV par salle : décompte, surveillants, incidents, signatures.', ['filiere', 'semestre', 'date', 'slot', 'local', 'module']],
  ['emargement', 'Listes d’émargement', 'Liste nominative par salle, ou lignes vierges sans inscriptions.', ['filiere', 'semestre', 'date', 'slot', 'local', 'module']],
  ['convocations', 'Calendriers des professeurs', 'Le calendrier individuel et la convocation de chaque professeur.', ['prof', 'filiere']],
  ['etudiants', 'Convocations étudiants', 'Une page par étudiant inscrit.', ['filiere', 'semestre']],
  ['charge', 'Charge de surveillance', 'Équilibre des surveillances par professeur.', []],
];

export default function Documents() {
  const { state } = useStore();
  const { tables: t, exams, issues } = state;
  const [filter, setFilter] = useState<Partial<Record<Key, string>>>({});

  const lists: [Key, string, [string, string][]][] = [
    ['filiere', 'Toutes les filières', t.Filieres.map((f) => [String(f.ID), String(f.Nom)])],
    ['semestre', 'Tous les semestres', [...new Set(t.Modules.map((m) => String(m.Semestre)))].sort().map((s) => [s, `Semestre ${s}`])],
    ['prof', 'Tous les professeurs', t.Professeurs.map((p) => [String(p.ID), String(p.Nom)])],
    ['local', 'Tous les locaux', t.Locaux.map((l) => [String(l.ID), String(l.Nom)])],
    ['slot', 'Tous les créneaux', t.Creneaux.map((c) => [String(c.ID), slotLabel(t, String(c.ID))])],
    ['date', 'Toutes les dates', [...new Set(t.Creneaux.map((c) => String(c.Date)).filter(Boolean))].map((d) => [d, d.split('-').reverse().join('/')])],
    ['module', 'Tous les modules', t.Modules.map((m) => [String(m.ID), `${m.ID} — ${m.Intitule}`])],
  ];

  const url = (type: string, keys: Key[], download = false, kind = 'pdf') => {
    const q = new URLSearchParams();
    keys.forEach((k) => filter[k] && q.set(k, filter[k]!));
    if (download) q.set('download', '1');
    return `/api/${kind}/${type}?${q}`;
  };

  return (
    <>
      <div className="head"><div><h1>Documents</h1><p className="muted">Choisissez les filtres, puis ouvrez ou téléchargez. Chaque document n’utilise que les filtres qui le concernent.</p></div></div>
      {!exams.length && <div className="alert warning">Aucun examen planifié : générez d’abord le planning.</div>}
      {issues.some((i) => i.level === 'error') && <div className="alert error">Le planning contient des conflits. Corrigez-les avant de diffuser des documents.</div>}
      <div className="card row">
        {lists.map(([key, label, list]) => (
          <select key={key} value={filter[key] ?? ''} onChange={(e) => setFilter({ ...filter, [key]: e.target.value })}>
            <option value="">{label}</option>
            {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
        <button onClick={() => setFilter({})}>Réinitialiser</button>
      </div>
      <h2>Excel</h2>
      <div className="grid wide">
        {EXCEL.map(([type, title, text, keys]) => (
          <div key={type} className="card">
            <h2>{title}</h2>
            <p className="muted">{text}</p>
            <a className="btn primary" href={url(type, keys, false, 'xlsx')}><Download size={16} />Télécharger</a>
          </div>
        ))}
      </div>
      <h2>PDF</h2>
      <div className="grid wide">
        {DOCS.map(([type, title, text, keys]) => (
          <div key={type} className="card">
            <h2>{title}</h2>
            <p className="muted">{text}</p>
            <div className="row">
              <a className="btn" href={url(type, keys)} target="_blank"><Eye size={16} />Aperçu</a>
              <a className="btn primary" href={url(type, keys, true)}><Download size={16} />Télécharger</a>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
