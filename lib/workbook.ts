// Excel <-> model. The styled workbook written here IS the database.
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { DEFAULT_PARAMS, TABLES, emptyTables, sessionModules, type Data, type Exam, type Row } from './schema.ts';

const GREEN = 'FF14532D';
const BAND = 'FFF0FDF4';
const LINE = 'FFD1E7DA';

export const text = (v: unknown): string => {
  if (v == null) return '';
  if (v instanceof Date) {
    // Excel time-only values are dated 1899/1900.
    return v.getUTCFullYear() < 1901 ? v.toISOString().slice(11, 16) : v.toISOString().slice(0, 10);
  }
  if (typeof v === 'object') {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: string };
    if (o.richText) return o.richText.map((r) => r.text).join('');
    if ('result' in o) return text(o.result);
    return String(o.text ?? '');
  }
  return String(v).trim();
};

export function readSheet(wb: ExcelJS.Workbook, name: string): Row[] | null {
  const ws = wb.getWorksheet(name);
  if (!ws) return null;
  const headers: string[] = [];
  ws.getRow(1).eachCell((c, i) => { headers[i] = text(c.value); });
  const rows: Row[] = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const row: Row = {};
    let filled = false;
    headers.forEach((h, i) => {
      if (!h) return;
      const v = text(r.getCell(i).value);
      if (v) filled = true;
      row[h] = v;
    });
    if (filled) rows.push(row);
  });
  return rows;
}

// Some generators (the original ExamPlan.xlsx among them) prefix every tag with "x:",
// which ExcelJS cannot read. Rewrite those parts before loading.
export async function normalise(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  let changed = false;
  for (const name of Object.keys(zip.files).filter((n) => n.startsWith('xl/') && n.endsWith('.xml'))) {
    const xml = await zip.file(name)!.async('string');
    if (!xml.includes('<x:')) continue;
    zip.file(name, xml.replace(/<(\/?)x:/g, '<$1').replace(/xmlns:x=/g, 'xmlns='));
    changed = true;
  }
  return changed ? zip.generateAsync({ type: 'nodebuffer' }) : buffer;
}

export async function parseWorkbook(buffer: Buffer): Promise<{ data: Data; problems: string[] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await normalise(buffer)) as unknown as ArrayBuffer);
  const problems: string[] = [];
  const tables = emptyTables();

  for (const def of TABLES) {
    const rows = readSheet(wb, def.name);
    if (!rows) {
      if (def.name !== 'Etudiants' && def.name !== 'Prerequis') problems.push(`Feuille manquante : ${def.name}`);
      continue;
    }
    const ws = wb.getWorksheet(def.name)!;
    const headers = def.columns.map((_, i) => text(ws.getRow(1).getCell(i + 1).value));
    // Columns added by the application are optional in older workbooks.
    const optional = ['Email', 'Batiment', 'Date', 'Code', 'Priorite', 'Note'];
    def.columns.forEach((c, i) => {
      if (headers[i] !== c.key && !(optional.includes(c.key) && !headers[i]))
        problems.push(`Feuille ${def.name} : colonne ${i + 1} attendue « ${c.key} », trouvée « ${headers[i] || 'vide'} »`);
    });
    tables[def.name] = rows.map((r) => Object.fromEntries(def.columns.map((c) => {
      const v = r[c.key] ?? '';
      return [c.key, c.type === 'int' && /^\d+$/.test(String(v)) ? Number(v) : v];
    })) as Row);
  }
  for (const [key, value] of DEFAULT_PARAMS)
    if (!tables.Parametres.some((r) => r.Cle === key)) tables.Parametres.push({ Cle: key, Valeur: value });

  const exams = new Map<string, Exam>();
  for (const p of readSheet(wb, 'Planning') ?? []) {
    const module = String(p.Module);
    exams.set(module, { module, creneau: String(p.Creneau), rooms: [] });
  }
  for (const o of readSheet(wb, 'Occupation') ?? [])
    exams.get(String(o.Module))?.rooms.push({ local: String(o.Local), effectif: Number(o.Effectif), profs: [] });
  for (const s of readSheet(wb, 'Surveillance') ?? [])
    exams.get(String(s.Module))?.rooms.find((r) => r.local === String(s.Local))?.profs.push(String(s.Professeur));
  const conflicts = (readSheet(wb, 'Conflits') ?? []).map((r) => ({ module: String(r.Module), motif: String(r.Motif) }));

  return { data: { tables, exams: [...exams.values()], conflicts }, problems };
}

export function addSheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: (string | number)[][], tab: string) {
  const ws = wb.addWorksheet(name, {
    properties: { tabColor: { argb: tab }, defaultRowHeight: 18 },
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
  });
  ws.addRow(headers);
  rows.forEach((r) => ws.addRow(r));
  headers.forEach((h, i) => {
    const longest = rows.reduce((max, r) => Math.max(max, String(r[i] ?? '').length), h.length);
    ws.getColumn(i + 1).width = Math.min(48, Math.max(12, longest + 4));
  });
  ws.eachRow((row, n) => {
    for (let i = 1; i <= headers.length; i++) {
      const cell = row.getCell(i);
      cell.font = n === 1 ? { name: 'Calibri', bold: true, color: { argb: 'FFFFFFFF' } } : { name: 'Calibri' };
      cell.alignment = { vertical: 'middle', indent: 1 };
      cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      if (n === 1 || n % 2 === 1)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: n === 1 ? GREEN : BAND } };
    }
  });
  ws.getRow(1).height = 24;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' };
  return ws;
}

export async function buildWorkbook(data: Data): Promise<Buffer> {
  const { tables: t, exams, conflicts } = data;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ExamPlan — Hicham Boudouch';

  const dash = wb.addWorksheet('Dashboard', { properties: { tabColor: { argb: GREEN } }, views: [{ showGridLines: false }] });
  dash.columns = [{ width: 34 }, { width: 18 }, { width: 62 }];
  const sum = (key: string, rows: Row[]) => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
  const nbExams = sessionModules(t).length;
  const lines: [string, ExcelJS.CellValue, string][] = [
    ['EXAMPLAN UNIVERSITY', 'Valeur', 'Comment utiliser ce classeur'],
    ['Examens de la session', nbExams, 'Ce classeur est la base de données de l’application ExamPlan.'],
    ['Planifiés', { formula: 'COUNTA(Planning!A2:A5000)', result: exams.length }, 'Ne pas renommer les feuilles ni déplacer les colonnes.'],
    ['Non planifiés', { formula: 'B2-B3', result: nbExams - exams.length }, 'Fermer Excel avant d’enregistrer depuis l’application.'],
    ['Professeurs', { formula: 'COUNTA(Professeurs!A2:A5000)', result: t.Professeurs.length }, 'Les feuilles de saisie vont de Filieres à Parametres.'],
    ['Locaux', { formula: 'COUNTA(Locaux!A2:A5000)', result: t.Locaux.length }, 'Planning, Occupation et Surveillance sont générés.'],
    ['Places disponibles par créneau', { formula: 'SUM(Locaux!C2:C5000)', result: sum('Capacite', t.Locaux) }, ''],
    ['Créneaux', { formula: 'COUNTA(Creneaux!A2:A5000)', result: t.Creneaux.length }, ''],
    ['Étudiants', { formula: 'COUNTA(Etudiants!A2:A5000)', result: t.Etudiants.length }, ''],
  ];
  lines.forEach((line, i) => {
    const row = dash.addRow(line);
    row.height = i === 0 ? 34 : 24;
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.alignment = { vertical: 'middle', indent: 1 };
      cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      cell.font = i === 0
        ? { name: 'Calibri', bold: true, size: col === 1 ? 16 : 12, color: { argb: 'FFFFFFFF' } }
        : col === 2 ? { name: 'Calibri', bold: true, size: 14, color: { argb: GREEN } }
          : { name: 'Calibri', color: { argb: col === 3 ? 'FF64748B' : 'FF0F172A' } };
      if (i === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    });
  });

  for (const def of TABLES) {
    const ws = addSheet(wb, def.name, def.columns.map((c) => c.key),
      t[def.name].map((r) => def.columns.map((c) => r[c.key] ?? '')), 'FF16A34A');
    // Drop-down lists so that editing directly in Excel stays consistent.
    def.columns.forEach((c, i) => {
      let formula: string | undefined;
      if (c.type === 'enum') formula = `"${c.options!.join(',')}"`;
      else if (c.type === 'ref' && c.ref !== 'Ressource') formula = `${c.ref}!$A$2:$A$5000`;
      if (!formula) return;
      for (let n = 2; n <= t[def.name].length + 50; n++)
        ws.getCell(n, i + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [formula] };
    });
  }

  const modules = new Map(t.Modules.map((m) => [String(m.ID), m]));
  const slots = new Map(t.Creneaux.map((c) => [String(c.ID), c]));
  const planning = exams.map((e) => {
    const m = modules.get(e.module) ?? {};
    const c = slots.get(e.creneau) ?? {};
    return [e.module, m.Filiere ?? '', m.Semestre ?? '', m.Intitule ?? '', c.Jour ?? '', c.Debut ?? '', c.Fin ?? '', m.Responsable ?? '', e.creneau];
  });
  const occupation = exams.flatMap((e) => e.rooms.map((r) => [e.module, e.creneau, r.local, r.effectif]));
  const guards = exams.flatMap((e) => e.rooms.flatMap((r) => r.profs.map((p) => [e.module, e.creneau, r.local, p])));
  const planHeaders = ['Module', 'Filiere', 'Semestre', 'Intitule', 'Jour', 'Debut', 'Fin', 'Responsable', 'Creneau'];
  const out = 'FF64748B';
  addSheet(wb, 'Planning', planHeaders, planning, out);
  addSheet(wb, 'Occupation', ['Module', 'Creneau', 'Local', 'Effectif'], occupation, out);
  addSheet(wb, 'Surveillance', ['Module', 'Creneau', 'Local', 'Professeur'], guards, out);
  addSheet(wb, 'Conflits', ['Module', 'Motif'], conflicts.map((c) => [c.module, c.motif]), 'FFDC2626');
  addSheet(wb, 'Vue_Promotion', planHeaders, planning, out);
  addSheet(wb, 'Vue_Professeur', ['Module', 'Creneau', 'Local', 'Professeur'], guards, out);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
