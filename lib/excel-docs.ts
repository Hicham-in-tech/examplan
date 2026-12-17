// Printable Excel documents: exam calendar, teacher calendars and minutes (PV).
import ExcelJS from 'exceljs';
import { byId, seatsOf, selectExams, type Filter } from './select.ts';
import { dayLabel, paperKey, param, type Data, type Exam } from './schema.ts';

export const XLSX_TYPES = { ancien: 'old-design-output', couleurs: 'planning-couleurs', calendrier: 'calendrier-examens', professeurs: 'calendriers-professeurs', pv: 'proces-verbaux' } as const;
export type XlsxType = keyof typeof XLSX_TYPES;

const GREEN = 'FF14532D', MID = 'FF16A34A', PALE = 'FFF0FDF4', LINE = 'FF9CC3AB';
const thin = { style: 'thin' as const, color: { argb: LINE } };
const BOX = { top: thin, bottom: thin, left: thin, right: thin };
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

// Same palette as the Planning screen: background = filière, thick left edge = semester.
const HUES = [142, 205, 35, 275, 345, 175, 55, 230];
const SEMESTER_COLOUR: Record<number, string> = { 1: 'FF16A34A', 2: 'FF0D9488', 3: 'FFF59E0B', 4: 'FFEA580C', 5: 'FF2563EB', 6: 'FF7C3AED' };
function hsl(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const k = (n: number) => { const v = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(v - 3, 9 - v, 1)))); };
  return 'FF' + [k(0), k(8), k(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

type Style = 'title' | 'sub' | 'head' | 'label' | 'body';

function put(ws: ExcelJS.Worksheet, row: number, col: number, value: ExcelJS.CellValue, style: Style = 'body', span = 1) {
  if (span > 1) ws.mergeCells(row, col, row, col + span - 1);
  for (let c = col; c < col + span; c++) {
    const cell = ws.getCell(row, c);
    cell.alignment = { vertical: 'middle', wrapText: true, horizontal: style === 'body' || style === 'label' ? 'left' : 'center', indent: style === 'body' || style === 'label' ? 1 : 0 };
    if (style !== 'title' && style !== 'sub') cell.border = BOX;
    cell.font = {
      name: 'Calibri', size: style === 'title' ? 16 : 10, bold: style === 'title' || style === 'head' || style === 'label',
      color: { argb: style === 'head' ? 'FFFFFFFF' : style === 'title' ? GREEN : 'FF0F172A' },
    };
    if (style === 'head') cell.fill = fill(GREEN);
    if (style === 'label') cell.fill = fill(PALE);
  }
  ws.getCell(row, col).value = value;
}

export async function buildExcelDoc(data: Data, type: XlsxType, f: Filter): Promise<Buffer> {
  const t = data.tables;
  const modules = byId(t.Modules), slots = byId(t.Creneaux), rooms = byId(t.Locaux);
  const profs = byId(t.Professeurs), filieres = byId(t.Filieres);
  const profName = (p: string) => (p ? String(profs.get(p)?.Nom ?? p) : '');
  const roomName = (l: string) => String(rooms.get(l)?.Nom ?? l);
  const exams = selectExams(data, f);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ExamPlan — Hicham Boudouch';

  const names = new Set<string>();
  const sheet = (wanted: string, widths: number[], landscape: boolean) => {
    let name = wanted.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31);
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${name.slice(0, 27)} (${n})`;
    names.add(name.toLowerCase());
    const ws = wb.addWorksheet(name, { views: [{ showGridLines: false }] });
    ws.columns = widths.map((width) => ({ width }));
    ws.pageSetup = {
      paperSize: 9, orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    };
    ws.headerFooter = { oddFooter: '&L&8ExamPlan&R&8Page &P / &N' };
    return ws;
  };
  /** Three-line letterhead; returns the next free row. */
  const letterhead = (ws: ExcelJS.Worksheet, title: string, sub: string) => {
    const n = ws.columns.length;
    put(ws, 1, 1, `${param(t, 'Universite')} — ${param(t, 'Etablissement')}`, 'sub', n);
    put(ws, 2, 1, `Année universitaire ${param(t, 'Annee universitaire')} · ${param(t, 'Session')}`, 'sub', n);
    put(ws, 3, 1, title, 'title', n);
    ws.getRow(3).height = 28;
    put(ws, 4, 1, sub, 'sub', n);
    ws.getRow(4).height = 20;
    return 6;
  };
  const info = (e: Exam) => {
    const m = modules.get(e.module)!, c = slots.get(e.creneau)!;
    return { m, c, date: dayLabel(t, Number(c.Jour)), time: `${c.Debut} – ${c.Fin}` };
  };
  const head = (ws: ExcelJS.Worksheet, row: number, values: string[]) => {
    values.forEach((v, i) => put(ws, row, i + 1, v, 'head'));
    ws.getRow(row).height = 22;
    ws.pageSetup.printTitlesRow = `${row}:${row}`;
    ws.views = [{ state: 'frozen', ySplit: row, showGridLines: false }];
  };

  // Old design: the plain list of the faculty's former calendar (PRQ/CALENDRIER.xlsx), one row per exam.
  if (type === 'ancien') {
    const ws = wb.addWorksheet('Feuil1');
    ws.columns = [8.7, 22.5, 8.7, 8.7, 8.7, 8.7, 32, 8.7, 36.7].map((width) => ({ width }));
    const font = { name: 'Times New Roman', size: 11 };
    const line = { style: 'thin' as const };
    const hour = (h: unknown) => String(h).replace(':', 'H');
    const order = new Map(t.Filieres.map((x, i) => [String(x.ID), i]));
    const list = [...exams].sort((a, b) => {
      const [x, y] = [modules.get(a.module)!, modules.get(b.module)!];
      return (order.get(String(x.Filiere)) ?? 99) - (order.get(String(y.Filiere)) ?? 99);
    });
    const rows = [['', 'Jour', 'Début', 'Fin', 'Filière', 'Module', 'Intitulé', 'Effectif', 'Responsable matière'],
      ...list.map((e) => {
        const { m, c, date } = info(e);
        return [`JR${c.Jour}CR${String(c.ID).replace(/^.*C/, '')}`, date.toUpperCase(), hour(c.Debut), hour(c.Fin), String(m.Filiere), String(m.Code), String(m.Intitule),
          Number(m.Effectif), m.Responsable ? profName(String(m.Responsable)).replace(/^(Pr\.?\s*)?/, 'Pr. ') : ''];
      })];
    rows.forEach((values, r) => {
      const row = ws.getRow(r + 1);
      row.height = r === 0 ? 30 : 15;
      values.forEach((v, i) => {
        const cell = row.getCell(i + 1);
        cell.value = v;
        cell.font = font;
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: i === 5 || i === 6 || i === 8 };
        cell.border = { left: line, right: line, top: line, bottom: line };
      });
    });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  if (type === 'couleurs') {
    const filiereList = t.Filieres.filter((x) => !f.filiere || x.ID === f.filiere);
    const tone = (filiere: string) => HUES[Math.max(0, t.Filieres.findIndex((x) => x.ID === filiere)) % HUES.length];
    const days = [...new Set(t.Creneaux.map((c) => Number(c.Jour)))].sort((a, b) => a - b);
    const times = [...new Set(t.Creneaux.map((c) => `${c.Debut}|${c.Fin}`))].sort();
    const semesters = [...new Set(exams.map((e) => Number(modules.get(e.module)!.Semestre)))].sort((a, b) => a - b);
    const width = Math.max(days.length + 3, filiereList.length, semesters.length + 1);
    const ws = sheet('Planning couleurs', [26, ...Array.from({ length: width - 1 }, (_, i) => (i < days.length ? 38 : 16))], true);
    let row = letterhead(ws, 'Planning des examens en couleurs', 'Fond = filière · trait épais à gauche = semestre');

    // Legend.
    put(ws, row, 1, 'Légende — filières (couleur du fond)', 'sub', width);
    ws.getCell(row++, 1).alignment = { horizontal: 'left' };
    filiereList.forEach((x, i) => {
      put(ws, row, i + 1, `${x.ID} — ${x.Nom}`, 'label');
      ws.getCell(row, i + 1).fill = fill(hsl(tone(String(x.ID)), 70, 88));
      ws.getCell(row, i + 1).border = { ...BOX, left: { style: 'thick', color: { argb: hsl(tone(String(x.ID)), 60, 40) } } };
    });
    ws.getRow(row++).height = 30;
    put(ws, row, 1, 'Légende — semestres (trait épais à gauche, matin = S1 et S5, après-midi = S3)', 'sub', width);
    ws.getCell(row++, 1).alignment = { horizontal: 'left' };
    semesters.forEach((s, i) => {
      put(ws, row, i + 1, `S${s}`, 'label');
      ws.getCell(row, i + 1).border = { ...BOX, left: { style: 'thick', color: { argb: SEMESTER_COLOUR[s] ?? 'FF64748B' } } };
      ws.getCell(row, i + 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: SEMESTER_COLOUR[s] ?? 'FF64748B' } };
    });
    ws.getRow(row++).height = 24;
    row++;

    // Grid: columns = days, one exam per cell.
    head(ws, row, ['Horaire', ...days.map((d) => dayLabel(t, d))]);
    ws.views = [{ showGridLines: false }];
    row++;
    times.forEach((key, index) => {
      const [debut, fin] = key.split('|');
      const cells = days.map((d) => {
        const slot = t.Creneaux.find((c) => Number(c.Jour) === d && c.Debut === debut && c.Fin === fin);
        const list = slot ? exams.filter((e) => e.creneau === slot.ID)
          .sort((a, b) => t.Filieres.findIndex((x) => x.ID === modules.get(a.module)!.Filiere) - t.Filieres.findIndex((x) => x.ID === modules.get(b.module)!.Filiere)
            || Number(modules.get(a.module)!.Semestre) - Number(modules.get(b.module)!.Semestre)) : [];
        return { slot, list };
      });
      const rows = Math.max(1, ...cells.map((c) => c.list.length));
      put(ws, row, 1, `CR${index + 1}\n${debut} – ${fin}`, 'label', 1);
      if (rows > 1) ws.mergeCells(row, 1, row + rows - 1, 1);
      ws.getCell(row, 1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      for (let k = 1; k < rows; k++) ws.getCell(row + k, 1).border = BOX;
      cells.forEach(({ slot, list }, i) => {
        for (let k = 0; k < rows; k++) {
          const cell = ws.getCell(row + k, i + 2);
          const e = list[k];
          if (!e) {
            cell.fill = fill(slot ? 'FFFFFFFF' : 'FFF1F5F9');
            cell.border = BOX;
            if (!slot && k === 0) { cell.value = 'Pas d’examen'; cell.font = { italic: true, size: 9, color: { argb: 'FF94A3B8' } }; cell.alignment = { horizontal: 'center', vertical: 'middle' }; }
            continue;
          }
          const m = modules.get(e.module)!;
          cell.value = {
            richText: [
              { text: `S${m.Semestre} · ${m.Code} ${m.Intitule}\n`, font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } } },
              { text: `${m.Responsable ? profName(String(m.Responsable)) : 'Responsable ?'}\n`, font: { name: 'Calibri', size: 10, bold: true, color: { argb: hsl(tone(String(m.Filiere)), 60, 28) } } },
              { text: e.rooms.map((r) => roomName(r.local)).join(', ') + (m.Note ? ` · ${m.Note}` : ''), font: { name: 'Calibri', size: 9, color: { argb: 'FF475569' } } },
            ],
          };
          cell.fill = fill(hsl(tone(String(m.Filiere)), 70, 88));
          cell.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
          cell.border = { ...BOX, left: { style: 'thick', color: { argb: SEMESTER_COLOUR[Number(m.Semestre)] ?? 'FF64748B' } } };
        }
      });
      for (let k = 0; k < rows; k++) ws.getRow(row + k).height = 58;
      row += rows;
    });

    // Professors: the days they work and how many.
    row += 2;
    const dayKey = (e: Exam) => Number(slots.get(e.creneau)!.Jour);
    const workers = t.Professeurs.filter((p) => !f.prof || p.ID === f.prof)
      .map((p) => ({ p, mine: exams.filter((e) => modules.get(e.module)!.Responsable === p.ID || e.rooms.some((r) => r.profs.includes(String(p.ID)))) }))
      // A module shared by several filières is one exam for the professor.
      .map(({ p, mine }) => ({ p, mine: mine.filter((e, i) => mine.findIndex((o) => o.creneau === e.creneau && paperKey(modules.get(o.module)!) === paperKey(modules.get(e.module)!)) === i) }))
      .filter((x) => x.mine.length)
      .sort((a, b) => String(a.p.Nom).localeCompare(String(b.p.Nom), 'fr'));
    const spread = workers.map((x) => new Set(x.mine.map(dayKey)).size);
    put(ws, row, 1, 'Professeurs : jours de présence', 'title', width);
    ws.getRow(row++).height = 26;
    put(ws, row, 1, `${workers.length} professeurs · ${spread.filter((n) => n === 1).length} sur un seul jour · ${spread.filter((n) => n === 2).length} sur deux jours · ${spread.filter((n) => n > 2).length} sur trois jours ou plus`, 'sub', width);
    ws.getCell(row++, 1).alignment = { horizontal: 'left' };
    head(ws, row, ['Professeur', ...days.map((d) => dayLabel(t, d)), 'Nb jours', 'Nb examens']);
    ws.views = [{ showGridLines: false }];
    row++;
    workers.forEach(({ p, mine }, n) => {
      put(ws, row, 1, String(p.Nom), 'label');
      days.forEach((d, i) => {
        const here = mine.filter((e) => dayKey(e) === d).sort((a, b) => String(slots.get(a.creneau)!.Debut).localeCompare(String(slots.get(b.creneau)!.Debut)));
        const text = here.map((e) => `${slots.get(e.creneau)!.Debut} ${modules.get(e.module)!.Code}${modules.get(e.module)!.Responsable === p.ID ? '' : ' (surv.)'}`).join(' · ');
        put(ws, row, i + 2, text || '—');
        const cell = ws.getCell(row, i + 2);
        cell.fill = fill(text ? 'FFDCFCE7' : 'FFF8FAFC');
        cell.font = { name: 'Calibri', size: 10, bold: !!text, color: { argb: text ? GREEN : 'FF94A3B8' } };
      });
      const count = spread[n];
      put(ws, row, days.length + 2, count, 'body');
      put(ws, row, days.length + 3, mine.length, 'body');
      const c = ws.getCell(row, days.length + 2);
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = fill(count === 1 ? 'FF16A34A' : count === 2 ? 'FFF59E0B' : 'FFDC2626');
      ws.getCell(row, days.length + 3).alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(row++).height = 22;
    });
    delete ws.pageSetup.printTitlesRow;
    ws.pageSetup.fitToHeight = 0;
    if (!exams.length) put(ws, row, 1, 'Aucun examen pour cette sélection.');
  }

  if (type === 'calendrier') {
    // Grid: one line per slot, one column per filière.
    const columns = t.Filieres.filter((x) => !f.filiere || x.ID === f.filiere);
    const ws = sheet('Calendrier général', [24, 14, ...columns.map(() => 34)], true);
    let row = letterhead(ws, 'Calendrier des examens', 'Une ligne par créneau, une colonne par filière');
    head(ws, row++, ['Date', 'Horaire', ...columns.map((x) => String(x.ID))]);
    let lastDay = 0, firstRow = row;
    const used = new Set(exams.map((e) => e.creneau));
    for (const c of [...t.Creneaux].filter((c) => used.has(String(c.ID))).sort((a, b) => Number(a.Jour) - Number(b.Jour) || String(a.Debut).localeCompare(String(b.Debut)))) {
      if (Number(c.Jour) !== lastDay) {
        if (row - firstRow > 1) ws.mergeCells(firstRow, 1, row - 1, 1);
        lastDay = Number(c.Jour);
        firstRow = row;
        put(ws, row, 1, dayLabel(t, lastDay), 'label');
      }
      put(ws, row, 2, `${c.Debut} – ${c.Fin}`, 'label');
      let lines = 1;
      columns.forEach((x, i) => {
        const text = exams.filter((e) => e.creneau === c.ID && modules.get(e.module)!.Filiere === x.ID)
          .map((e) => { const m = modules.get(e.module)!; return `S${m.Semestre} · ${m.Code} ${m.Intitule}\n→ ${e.rooms.map((r) => roomName(r.local)).join(', ')}${m.Note ? ` · ${m.Note}` : ''}`; })
          .join('\n');
        put(ws, row, i + 3, text);
        lines = Math.max(lines, text.split('\n').reduce((n, l) => n + Math.ceil(l.length / 38 || 1), 0));
      });
      ws.getRow(row).height = Math.max(32, lines * 13.5);
      row++;
    }
    if (row - firstRow > 1) ws.mergeCells(firstRow, 1, row - 1, 1);

    for (const x of columns) {
      const mine = exams.filter((e) => modules.get(e.module)!.Filiere === x.ID);
      if (!mine.length) continue;
      const s = sheet(String(x.ID), [24, 14, 6, 9, 52, 30, 26, 10], true);
      let r = letterhead(s, `Calendrier — ${x.Nom}`, `${mine.length} examens`);
      head(s, r++, ['Date', 'Horaire', 'S', 'Code', 'Module', 'Locaux', 'Responsable', 'Effectif']);
      for (const e of mine) {
        const i = info(e);
        [i.date, i.time, i.m.Semestre, i.m.Code, i.m.Intitule, e.rooms.map((a) => roomName(a.local)).join(', '), profName(String(i.m.Responsable)), Number(i.m.Effectif)]
          .forEach((v, k) => put(s, r, k + 1, v));
        s.getRow(r++).height = 30;
      }
    }

    const guard = sheet('Surveillance', [24, 14, 12, 46, 18, 30], true);
    let r = letterhead(guard, 'Répartition de la surveillance', 'Les places vides sont à compléter');
    head(guard, r++, ['Date', 'Horaire', 'Module', 'Intitulé', 'Local', 'Surveillant']);
    for (const e of exams) for (const room of e.rooms) for (const id of room.profs) {
      const i = info(e);
      [i.date, i.time, e.module, i.m.Intitule, roomName(room.local), profName(id)].forEach((v, k) => put(guard, r, k + 1, v));
      guard.getRow(r++).height = 20;
    }
  }

  if (type === 'professeurs') {
    const concerned = t.Professeurs.filter((p) => !f.prof || p.ID === f.prof)
      .map((p) => ({ p, mine: exams.filter((e) => modules.get(e.module)!.Responsable === p.ID || e.rooms.some((r) => r.profs.includes(String(p.ID)))) }))
      .filter((x) => x.mine.length);
    const summary = sheet('Synthèse', [36, 16, 20, 20], false);
    let s = letterhead(summary, 'Calendriers des professeurs', `${concerned.length} professeurs concernés`);
    head(summary, s++, ['Professeur', 'Examens', 'Responsable de', 'Surveillances']);
    for (const { p, mine } of concerned) {
      [String(p.Nom), mine.length, mine.filter((e) => modules.get(e.module)!.Responsable === p.ID).length,
        mine.filter((e) => e.rooms.some((r) => r.profs.includes(String(p.ID)))).length]
        .forEach((v, i) => put(summary, s, i + 1, v));
      summary.getRow(s++).height = 20;
    }
    for (const { p, mine } of concerned) {
      const ws = sheet(String(p.Nom), [24, 14, 12, 46, 8, 22, 26], true);
      let row = letterhead(ws, 'Calendrier individuel', String(p.Nom));
      head(ws, row++, ['Date', 'Horaire', 'Module', 'Intitulé', 'Filière', 'Local', 'Rôle']);
      for (const e of mine) {
        const i = info(e);
        const seated = e.rooms.filter((r) => r.profs.includes(String(p.ID)));
        const role = i.m.Responsable === p.ID ? (seated.length ? 'Responsable, surveille' : 'Responsable') : 'Surveillant';
        [i.date, i.time, i.m.Code, i.m.Intitule, i.m.Filiere, (seated.length ? seated : e.rooms).map((r) => roomName(r.local)).join(', '), role]
          .forEach((v, k) => put(ws, row, k + 1, v));
        ws.getRow(row++).height = 30;
      }
    }
    if (!concerned.length) put(summary, s, 1, 'Aucun examen pour cette sélection.');
  }

  if (type === 'pv') {
    for (const e of exams) for (const room of e.rooms) {
      if (f.local && room.local !== f.local) continue;
      const i = info(e);
      const ws = sheet(`${e.module} ${roomName(room.local)}`, [30, 24, 20, 28], false);
      let row = letterhead(ws, 'Procès-verbal d’examen', `${i.m.Code} — ${i.m.Intitule}`);
      const line = (label: string, value: ExcelJS.CellValue, height = 21) => {
        put(ws, row, 1, label, 'label');
        put(ws, row, 2, value, 'body', 3);
        ws.getRow(row++).height = height;
      };
      line('Filière / Semestre', `${filieres.get(String(i.m.Filiere))?.Nom ?? i.m.Filiere} / S${i.m.Semestre}`);
      line('Date', i.date);
      line('Horaire', i.time);
      line('Local', roomName(room.local));
      line('Effectif prévu dans ce local', room.effectif);
      line('Responsable du module', profName(String(i.m.Responsable)));
      row++;
      put(ws, row++, 1, 'Décompte', 'head', 4);
      for (const label of ['Étudiants présents', 'Étudiants absents', 'Copies remises', 'Heure effective de début', 'Heure effective de fin']) line(label, '');
      row++;
      ['Surveillant', 'Qualité', 'Heure d’arrivée', 'Signature'].forEach((v, k) => put(ws, row, k + 1, v, 'head'));
      row++;
      for (const seat of seatsOf(room.profs, profName)) {
        const quality = seat.id && seat.id === i.m.Responsable ? 'Responsable' : 'Surveillant';
        [seat.name, quality, '', ''].forEach((v, k) => put(ws, row, k + 1, v));
        ws.getRow(row++).height = 30;
      }
      row++;
      put(ws, row++, 1, 'Observations et incidents (fraude, retard, malaise, erreur de sujet…)', 'head', 4);
      ws.mergeCells(row, 1, row + 7, 4);
      put(ws, row, 1, '');
      for (let k = 0; k < 8; k++) for (let c = 1; c <= 4; c++) ws.getCell(row + k, c).border = BOX;
      row += 9;
      put(ws, row, 1, 'Le responsable du module', 'sub', 2);
      put(ws, row, 3, 'Le chef de département', 'sub', 2);
      ws.getCell(row, 1).font = ws.getCell(row, 3).font = { name: 'Calibri', bold: true, color: { argb: MID } };
      ws.pageSetup.printArea = `A1:D${row + 4}`;
      ws.pageSetup.fitToHeight = 1;
    }
    if (!exams.length) put(sheet('PV', [60], false), 1, 1, 'Aucun examen pour cette sélection.');
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
