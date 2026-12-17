// Import templates and per-table imports (add / update / replace). Server only.
// ExamPlan — created by Hicham Boudouch.
import ExcelJS from 'exceljs';
import { TABLES, type Row, type Table, type Tables } from './schema.ts';
import { addSheet, normalise, readSheet, text } from './workbook.ts';

export type Mode = 'add' | 'update' | 'upsert' | 'replace';
export const MODES: Mode[] = ['add', 'update', 'upsert', 'replace'];

const EXAMPLE: Record<string, (string | number)[]> = {
  Filieres: ['GI', 'Génie Informatique'],
  Modules: ['GI-M111', 'GI', 1, 'Analyse 1', 90, 'P001', 'M111', ''],
  Professeurs: ['P001', 'Nom Prénom', 'Permanent', 12, 'nom@exemple.ma'],
  Locaux: ['L01', 'Amphi 1', 120, 3, 'Bloc A', 1],
  Creneaux: ['J1C1', 1, '08:30', '10:00', '2027-01-04'],
  Etudiants: ['E0001', 'Nom Prénom', 'GI', 1],
  Inscriptions: ['E0001', 'GI-M111'],
  Eligibilite: ['GI-M111', 'P001'],
  Prerequis: ['GI-M231', 'GI-M111'],
  Indisponibilites: ['Professeur', 'P001', 'J1C1'],
  Parametres: ['Annee universitaire', '2026-2027'],
};

const help = (def: Table) => def.columns.map((c) => [
  c.key, c.required ? 'obligatoire' : 'facultatif',
  c.type === 'enum' ? c.options!.join(' / ') : c.type === 'ref' ? `ID existant dans ${c.ref}` : c.type === 'int' ? 'nombre entier' : c.type === 'time' ? 'HH:MM' : c.type === 'date' ? 'AAAA-MM-JJ' : 'texte',
]);

/** One sheet per table (headers only, so nothing is imported by mistake) + a "Lisez-moi" sheet with examples. */
export async function buildTemplate(name: string): Promise<Buffer> {
  const defs = name === 'all' ? TABLES : TABLES.filter((d) => d.name === name);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ExamPlan — Hicham Boudouch';
  for (const def of defs) addSheet(wb, def.name, def.columns.map((c) => c.key), [], 'FF16A34A');
  const info = addSheet(wb, 'Lisez-moi', ['Feuille', 'Colonne', 'Obligatoire', 'Format', 'Exemple'],
    defs.flatMap((def) => help(def).map(([k, req, fmt], i) => [def.name, k, req, fmt, EXAMPLE[def.name]?.[i] ?? ''])), 'FF64748B');
  info.getColumn(1).width = 20;
  info.addRow([]);
  [
    'Remplissez uniquement les feuilles vertes, à partir de la ligne 2. Ne renommez ni les feuilles ni les colonnes.',
    'Ajouter : seules les lignes dont l’ID est nouveau sont ajoutées.',
    'Mettre à jour / corriger : la ligne dont l’ID existe est modifiée ; une cellule vide laisse la valeur actuelle. Mettez seulement l’ID et la colonne à corriger.',
    'Remplacer : le contenu de la feuille remplace toute la table.',
    'Tout est vérifié avant l’enregistrement ; rien ne change sans votre confirmation.',
  ].forEach((l) => info.addRow([l]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const keyOf = (def: Table, r: Row) =>
  def.id ? String(r.ID) : def.name === 'Parametres' ? String(r.Cle) : def.columns.map((c) => String(r[c.key] ?? '')).join('|');

export interface Merge { rows: Row[]; added: number; updated: number; skipped: string[] }

export async function readTableFile(buffer: Buffer, def: Table): Promise<{ rows: Row[]; present: string[] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await normalise(buffer)) as unknown as ArrayBuffer);
  const ws = wb.getWorksheet(def.name) ?? wb.worksheets.find((w) => w.name !== 'Lisez-moi');
  if (!ws) throw new Error('empty');
  const header: string[] = [];
  ws.getRow(1).eachCell((c) => header.push(text(c.value)));
  const present = def.columns.map((c) => c.key).filter((k) => header.includes(k));
  if (!present.length) throw new Error(`Aucune colonne reconnue dans la feuille « ${ws.name} »`);
  return { rows: readSheet(wb, ws.name) ?? [], present };
}

export function merge(def: Table, current: Row[], incoming: Row[], mode: Mode, present: string[]): Merge {
  const clean = (r: Row, base: Row = {}) => Object.fromEntries(def.columns.map((c) => {
    const raw = r[c.key];
    const v = raw === undefined || String(raw).trim() === '' ? undefined : String(raw).trim();
    // Empty cell on update = keep the current value.
    const out = v === undefined ? (base[c.key] ?? '') : c.type === 'int' && /^\d+$/.test(v) ? Number(v) : v;
    return [c.key, out];
  })) as Row;

  if (mode === 'replace') return { rows: incoming.map((r) => clean(r)), added: incoming.length, updated: 0, skipped: [] };

  const rows = current.map((r) => ({ ...r }));
  const index = new Map(rows.map((r, i) => [keyOf(def, r), i]));
  const merged: Merge = { rows, added: 0, updated: 0, skipped: [] };
  incoming.forEach((r, n) => {
    const at = `ligne ${n + 2}`;
    const k = keyOf(def, clean(r));
    const i = index.get(k);
    if (i === undefined) {
      if (mode === 'update') { merged.skipped.push(`${at} : « ${k} » n’existe pas (mise à jour seulement)`); return; }
      rows.push(clean(r)); index.set(k, rows.length - 1); merged.added++;
    } else {
      if (mode === 'add') { merged.skipped.push(`${at} : « ${k} » existe déjà (ignoré)`); return; }
      if (!def.id && def.name !== 'Parametres') { merged.skipped.push(`${at} : « ${k} » existe déjà`); return; }
      // Only columns present in the file are touched.
      const base = rows[i];
      const next = clean(r, base);
      for (const c of def.columns) if (!present.includes(c.key)) next[c.key] = base[c.key];
      rows[i] = next; merged.updated++;
    }
  });
  return merged;
}
