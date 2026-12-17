// ExamPlan — created by Hicham Boudouch.
// All printable documents.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { byId, seatsOf, selectExams, type Filter } from './select.ts';
import { dayLabel, param, slotLabel, type Data, type Exam } from './schema.ts';

export const PDF_TYPES = {
  calendrier: 'Calendrier des examens',
  planning: 'Planning détaillé',
  affichage: 'Affichage des salles',
  pv: 'Procès-verbaux d’examen',
  emargement: 'Listes d’émargement',
  convocations: 'Calendriers et convocations des professeurs',
  etudiants: 'Convocations étudiants',
  charge: 'Charge de surveillance',
} as const;
export type PdfType = keyof typeof PDF_TYPES;

export type { Filter } from './select.ts';

const GREEN: [number, number, number] = [20, 83, 45];
const PALE: [number, number, number] = [240, 253, 244];

export function buildPdf(data: Data, type: PdfType, f: Filter): ArrayBuffer {
  const t = data.tables;
  const modules = byId(t.Modules), slots = byId(t.Creneaux), rooms = byId(t.Locaux);
  const profs = byId(t.Professeurs), filieres = byId(t.Filieres), students = byId(t.Etudiants);
  const profName = (p: string) => String(profs.get(p)?.Nom ?? p);
  const roomName = (l: string) => String(rooms.get(l)?.Nom ?? l);
  const filiereName = (x: string) => String(filieres.get(x)?.Nom ?? x);
  const title = (id: string) => String(modules.get(id)?.Intitule ?? '');

  const exams = selectExams(data, f);

  const landscape = type === 'calendrier' || type === 'planning';
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let pages = 0;

  const page = (heading: string, sub = '') => {
    if (pages++) doc.addPage();
    doc.setFillColor(...GREEN);
    doc.rect(0, 0, W, 4, 'F');
    doc.setTextColor(60).setFont('helvetica', 'normal').setFontSize(9);
    doc.text(param(t, 'Universite'), 12, 12);
    doc.text(param(t, 'Etablissement'), 12, 16.5);
    doc.text(`Année universitaire ${param(t, 'Annee universitaire')}`, W - 12, 12, { align: 'right' });
    doc.text(param(t, 'Session'), W - 12, 16.5, { align: 'right' });
    doc.setTextColor(...GREEN).setFont('helvetica', 'bold').setFontSize(15);
    doc.text(heading, W / 2, 25, { align: 'center' });
    doc.setTextColor(60).setFont('helvetica', 'normal').setFontSize(10);
    if (sub) doc.text(sub, W / 2, 31, { align: 'center', maxWidth: W - 24 });
    return sub ? 36 : 31;
  };

  const table = (startY: number, head: string[], body: unknown[][], extra: Record<string, unknown> = {}) => {
    autoTable(doc, {
      startY, head: [head], body: body as string[][], theme: 'grid', margin: { left: 12, right: 12, bottom: 14 },
      styles: { fontSize: 9, cellPadding: 1.8, lineColor: [200, 220, 208], textColor: 20, valign: 'middle' },
      headStyles: { fillColor: GREEN, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: PALE },
      ...extra,
    });
    return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  };

  const scope = [
    f.filiere && filiereName(f.filiere), f.semestre && `Semestre ${f.semestre}`,
    f.prof && profName(f.prof), f.local && roomName(f.local),
  ].filter(Boolean).join(' · ') || 'Toutes les filières';

  // Students of a module, split over its rooms in alphabetical order.
  const seating = (e: Exam) => {
    const list = t.Inscriptions.filter((r) => r.Module === e.module)
      .map((r) => ({ id: String(r.Etudiant), nom: String(students.get(String(r.Etudiant))?.Nom ?? '') }))
      .sort((a, b) => (a.nom || a.id).localeCompare(b.nom || b.id, 'fr'));
    let from = 0;
    return e.rooms.map((r, i) => {
      // Any extra enrolment goes to the last room so that nobody is left out.
      const count = i === e.rooms.length - 1 ? Math.max(0, list.length - from) : r.effectif;
      const part = list.slice(from, from + count);
      from += count;
      return { ...r, students: part };
    });
  };
  const roomsFor = (e: Exam) => seating(e).filter((r) => !f.local || r.local === f.local);
  const info = (e: Exam) => {
    const m = modules.get(e.module)!;
    return `${e.module} — ${m.Intitule} · ${filiereName(String(m.Filiere))} · S${m.Semestre} · ${slotLabel(t, e.creneau)}`;
  };

  if (type === 'calendrier') {
    // One page per exam day: slots as lines, filières as columns.
    const columns = t.Filieres.filter((x) => !f.filiere || x.ID === f.filiere);
    const days = [...new Set(exams.map((e) => Number(slots.get(e.creneau)!.Jour)))].sort((a, b) => a - b);
    for (const day of days) {
      const y = page('Calendrier des examens', `${dayLabel(t, day)} · ${scope}`);
      const times = t.Creneaux.filter((c) => Number(c.Jour) === day).sort((a, b) => String(a.Debut).localeCompare(String(b.Debut)));
      const body = times.map((c) => [`${c.Debut}\n${c.Fin}`, ...columns.map((x) =>
        exams.filter((e) => e.creneau === c.ID && modules.get(e.module)!.Filiere === x.ID).map((e) => {
          const m = modules.get(e.module)!;
          return `S${m.Semestre} · ${m.Code} ${m.Intitule}\n> ${e.rooms.map((r) => roomName(r.local)).join(', ')}${m.Note ? ` · ${m.Note}` : ''}`;
        }).join('\n\n'))]).filter((line) => line.slice(1).some(Boolean));
      table(y, ['Horaire', ...columns.map((x) => String(x.ID))], body, {
        styles: { fontSize: 8, cellPadding: 1.8, lineColor: [200, 220, 208], valign: 'middle', textColor: 20 },
        columnStyles: { 0: { cellWidth: 18, fontStyle: 'bold' } },
      });
    }
  } else if (type === 'planning') {
    const y = page('Planning détaillé des examens', scope);
    table(y, ['Date', 'Horaire', 'Module', 'Intitulé', 'Filière', 'S', 'Locaux', 'Responsable'], exams.map((e) => {
      const m = modules.get(e.module)!, c = slots.get(e.creneau)!;
      return [dayLabel(t, Number(c.Jour)), `${c.Debut}–${c.Fin}`, e.module, m.Intitule, filiereName(String(m.Filiere)), m.Semestre,
        e.rooms.map((r) => `${roomName(r.local)} (${r.effectif})`).join(', '), profName(String(m.Responsable))];
    }));
  } else if (type === 'affichage') {
    for (const e of exams) for (const r of roomsFor(e)) {
      page(roomName(r.local), info(e));
      doc.setTextColor(...GREEN).setFont('helvetica', 'bold').setFontSize(54);
      doc.text(e.module, W / 2, 90, { align: 'center' });
      doc.setTextColor(30).setFontSize(22);
      doc.text(doc.splitTextToSize(title(e.module), W - 40), W / 2, 110, { align: 'center' });
      const c = slots.get(e.creneau)!;
      doc.text(`${dayLabel(t, Number(c.Jour))}    ${c.Debut} – ${c.Fin}`, W / 2, 140, { align: 'center' });
      doc.setFont('helvetica', 'normal').setFontSize(18);
      doc.text(`${r.effectif} places`, W / 2, 158, { align: 'center' });
      if (r.students.length) {
        const name = (s: { id: string; nom: string }) => s.nom || s.id;
        doc.text(doc.splitTextToSize(`De « ${name(r.students[0])} » à « ${name(r.students.at(-1)!)} »`, W - 40), W / 2, 172, { align: 'center' });
      }
    }
  } else if (type === 'pv') {
    for (const e of exams) for (const r of roomsFor(e)) {
      const m = modules.get(e.module)!, c = slots.get(e.creneau)!;
      let y = page('Procès-verbal d’examen', `${e.module} — ${m.Intitule}`);
      y = table(y, ['Rubrique', 'Information'], [
        ['Filière / Semestre', `${filiereName(String(m.Filiere))} / S${m.Semestre}`],
        ['Date et horaire', `${dayLabel(t, Number(c.Jour))} · ${c.Debut} – ${c.Fin}`],
        ['Local', roomName(r.local)],
        ['Effectif prévu dans ce local', r.effectif],
        ['Responsable du module', profName(String(m.Responsable))],
      ], { columnStyles: { 0: { cellWidth: 65, fontStyle: 'bold' } } });
      y = table(y + 4, ['Décompte', 'Nombre'], ['Étudiants présents', 'Étudiants absents', 'Copies remises', 'Heure effective de début', 'Heure effective de fin'].map((x) => [x, '']),
        { columnStyles: { 0: { cellWidth: 65 } }, styles: { fontSize: 9, minCellHeight: 7, lineColor: [200, 220, 208] } });
      y = table(y + 4, ['Surveillant', 'Qualité', 'Signature'], seatsOf(r.profs, profName).map((x) => [x.name, x.id && x.id === m.Responsable ? 'Responsable' : 'Surveillant', '']),
        { styles: { fontSize: 9, minCellHeight: 10, lineColor: [200, 220, 208], valign: 'middle' } });
      y = table(y + 4, ['Observations et incidents (fraude, retard, malaise, erreur de sujet…)'], [['']],
        { styles: { minCellHeight: 45, lineColor: [200, 220, 208] } });
      if (y > H - 38) y = page('Procès-verbal — signatures', `${e.module} · ${roomName(r.local)}`);
      doc.setTextColor(30).setFontSize(10);
      doc.text('Le responsable du module', 30, y + 10);
      doc.text('Le chef de département', W - 75, y + 10);
    }
  } else if (type === 'emargement') {
    for (const e of exams) for (const r of roomsFor(e)) {
      const y = page('Liste d’émargement', `${info(e)} · ${roomName(r.local)}`);
      // Without enrolments, print numbered blank lines to fill in by hand.
      const list = r.students.length ? r.students : Array.from({ length: r.effectif }, () => ({ id: '', nom: '' }));
      table(y, ['N°', 'Code', 'Nom et prénom', 'Signature entrée', 'Signature sortie'], list.map((s, i) => [i + 1, s.id, s.nom, '', '']), {
        styles: { fontSize: 9, minCellHeight: 8, lineColor: [200, 220, 208], valign: 'middle' },
        columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 28 }, 3: { cellWidth: 38 }, 4: { cellWidth: 38 } },
      });
    }
  } else if (type === 'convocations') {
    for (const p of t.Professeurs.filter((x) => !f.prof || x.ID === f.prof)) {
      const pid = String(p.ID);
      const duties = exams.flatMap((e) => {
        const m = modules.get(e.module)!, c = slots.get(e.creneau)!;
        const base = [dayLabel(t, Number(c.Jour)), `${c.Debut}–${c.Fin}`, `${e.module} — ${m.Intitule}`];
        const guard = e.rooms.filter((r) => r.profs.includes(pid)).map((r) => [...base, roomName(r.local), m.Responsable === pid ? 'Responsable et surveillant' : 'Surveillant']);
        return guard.length ? guard : m.Responsable === pid ? [[...base, e.rooms.map((r) => roomName(r.local)).join(', '), 'Responsable']] : [];
      });
      if (!duties.length) continue;
      let y = page('Calendrier individuel — convocation', String(p.Nom));
      y = table(y, ['Date', 'Horaire', 'Examen', 'Local', 'Rôle'], duties);
      if (y > H - 45) y = page('Convocation de surveillance', String(p.Nom));
      doc.setTextColor(30).setFontSize(10);
      doc.text('Merci de vous présenter 15 minutes avant le début de l’épreuve.', 12, y + 10);
      doc.text('L’administration', W - 55, y + 24);
    }
  } else if (type === 'etudiants') {
    const enrolled = new Map<string, unknown[][]>();
    for (const e of exams) {
      const c = slots.get(e.creneau)!;
      for (const r of seating(e)) for (const s of r.students) {
        if (!enrolled.has(s.id)) enrolled.set(s.id, []);
        enrolled.get(s.id)!.push([dayLabel(t, Number(c.Jour)), `${c.Debut}–${c.Fin}`, `${e.module} — ${title(e.module)}`, roomName(r.local)]);
      }
    }
    for (const [sid, rows] of [...enrolled].sort((a, b) => a[0].localeCompare(b[0]))) {
      const y = page('Convocation aux examens', `${students.get(sid)?.Nom ?? ''} — code ${sid}`);
      table(y, ['Date', 'Horaire', 'Examen', 'Local'], rows);
    }
  } else if (type === 'charge') {
    const y = page('Charge de surveillance', scope);
    table(y, ['ID', 'Nom', 'Type', 'Surveillances', 'Maximum', 'Examens en responsabilité'], t.Professeurs.map((p) => [
      p.ID, p.Nom, p.Type,
      exams.reduce((n, e) => n + e.rooms.filter((r) => r.profs.includes(String(p.ID))).length, 0),
      p['Charge max'],
      exams.filter((e) => modules.get(e.module)!.Responsable === p.ID).length,
    ]));
  }

  if (!pages) {
    page(PDF_TYPES[type], scope);
    doc.text(type === 'etudiants' ? 'Aucune inscription : importez les étudiants et leurs modules.' : 'Aucun examen ne correspond à cette sélection.', W / 2, 50, { align: 'center' });
  }
  const total = doc.getNumberOfPages();
  const printed = new Date().toLocaleDateString('fr-FR');
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setTextColor(130).setFont('helvetica', 'normal').setFontSize(8);
    doc.text(`ExamPlan · Hicham Boudouch · édité le ${printed}`, 12, H - 6);
    doc.text(`Page ${i} / ${total}`, W - 12, H - 6, { align: 'right' });
  }
  return doc.output('arraybuffer');
}
