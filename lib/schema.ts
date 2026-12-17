// ExamPlan — created by Hicham Boudouch.
// Single description of the workbook. Sheet names and column order are the ones
// the VBA macro expects: new columns are only ever added at the end.

export type ColType = 'text' | 'int' | 'time' | 'date' | 'enum' | 'ref';

export interface Col {
  key: string; // header written in row 1 of the sheet
  label: string;
  type: ColType;
  required?: boolean;
  ref?: TableName | 'Ressource'; // Ressource = professor or room, depending on "Type"
  options?: string[];
}

export type TableName =
  | 'Filieres' | 'Modules' | 'Professeurs' | 'Eligibilite' | 'Prerequis' | 'Locaux'
  | 'Creneaux' | 'Etudiants' | 'Inscriptions' | 'Indisponibilites' | 'Parametres';

export interface Table {
  name: TableName;
  label: string;
  hint: string;
  id?: boolean; // first column is a unique ID
  columns: Col[];
}

const id: Col = { key: 'ID', label: 'ID', type: 'text', required: true };

export const TABLES: Table[] = [
  { name: 'Filieres', label: 'Filières', hint: 'Les filières de l’établissement.', id: true, columns: [
    id, { key: 'Nom', label: 'Nom', type: 'text', required: true },
  ] },
  { name: 'Modules', label: 'Modules', hint: 'Une ligne par examen à planifier.', id: true, columns: [
    id,
    { key: 'Filiere', label: 'Filière', type: 'ref', ref: 'Filieres', required: true },
    { key: 'Semestre', label: 'Semestre', type: 'int', required: true },
    { key: 'Intitule', label: 'Intitulé', type: 'text', required: true },
    { key: 'Effectif', label: 'Effectif', type: 'int', required: true },
    { key: 'Responsable', label: 'Responsable', type: 'ref', ref: 'Professeurs' },
    { key: 'Code', label: 'Code', type: 'text', required: true },
    { key: 'Note', label: 'Note (affichée après le local)', type: 'text' },
  ] },
  { name: 'Professeurs', label: 'Professeurs', hint: 'Permanents et vacataires (jokers de surveillance).', id: true, columns: [
    id,
    { key: 'Nom', label: 'Nom', type: 'text', required: true },
    { key: 'Type', label: 'Type', type: 'enum', options: ['Permanent', 'Vacataire'], required: true },
    { key: 'Charge max', label: 'Charge max', type: 'int', required: true },
    { key: 'Email', label: 'Email', type: 'text' },
  ] },
  { name: 'Locaux', label: 'Locaux', hint: 'Salles et amphis, avec le nombre de surveillants requis.', id: true, columns: [
    id,
    { key: 'Nom', label: 'Nom', type: 'text', required: true },
    { key: 'Capacite', label: 'Capacité', type: 'int', required: true },
    { key: 'Surveillants', label: 'Surveillants', type: 'int', required: true },
    { key: 'Batiment', label: 'Bâtiment', type: 'text' },
    { key: 'Priorite', label: 'Priorité (1 = d’abord)', type: 'int' },
  ] },
  { name: 'Creneaux', label: 'Créneaux', hint: 'Jour numéroté, horaires sans chevauchement, date réelle facultative.', id: true, columns: [
    id,
    { key: 'Jour', label: 'Jour', type: 'int', required: true },
    { key: 'Debut', label: 'Début', type: 'time', required: true },
    { key: 'Fin', label: 'Fin', type: 'time', required: true },
    { key: 'Date', label: 'Date', type: 'date' },
  ] },
  { name: 'Etudiants', label: 'Étudiants', hint: 'Utilisés pour les listes d’émargement et les convocations.', id: true, columns: [
    id,
    { key: 'Nom', label: 'Nom complet', type: 'text', required: true },
    { key: 'Filiere', label: 'Filière', type: 'ref', ref: 'Filieres' },
    { key: 'Semestre', label: 'Semestre', type: 'int' },
  ] },
  { name: 'Inscriptions', label: 'Inscriptions', hint: 'Un couple étudiant / module par ligne, dettes comprises.', columns: [
    { key: 'Etudiant', label: 'Étudiant (ID)', type: 'text', required: true },
    { key: 'Module', label: 'Module', type: 'ref', ref: 'Modules', required: true },
  ] },
  { name: 'Eligibilite', label: 'Éligibilité', hint: 'Surveillants permanents autorisés en plus du responsable.', columns: [
    { key: 'Module', label: 'Module', type: 'ref', ref: 'Modules', required: true },
    { key: 'Professeur', label: 'Professeur', type: 'ref', ref: 'Professeurs', required: true },
  ] },
  { name: 'Prerequis', label: 'Prérequis', hint: 'Un module et un module dont il dépend (fichier PEREQUIS). Ils passent le même jour.', columns: [
    { key: 'Module', label: 'Module', type: 'ref', ref: 'Modules', required: true },
    { key: 'Prerequis', label: 'Prérequis', type: 'ref', ref: 'Modules', required: true },
  ] },
  { name: 'Indisponibilites', label: 'Indisponibilités', hint: 'Créneaux où un professeur ou un local est indisponible.', columns: [
    { key: 'Type', label: 'Type', type: 'enum', options: ['Professeur', 'Local'], required: true },
    { key: 'ID', label: 'Professeur ou local', type: 'ref', ref: 'Ressource', required: true },
    { key: 'Creneau', label: 'Créneau', type: 'ref', ref: 'Creneaux', required: true },
  ] },
  { name: 'Parametres', label: 'Paramètres', hint: 'En-tête des documents et poids de l’optimisation.', columns: [
    { key: 'Cle', label: 'Clé', type: 'text', required: true },
    { key: 'Valeur', label: 'Valeur', type: 'text' },
  ] },
];

export const table = (name: string) => TABLES.find((t) => t.name === name);

export type Row = Record<string, string | number>;
export type Tables = Record<TableName, Row[]>;

export interface Exam {
  module: string;
  creneau: string;
  rooms: { local: string; effectif: number; profs: string[] }[];
}
export interface Unplaced { module: string; motif: string }
export interface Data { tables: Tables; exams: Exam[]; conflicts: Unplaced[] }

export interface Issue { level: 'error' | 'warning'; message: string; module?: string }

export const emptyTables = (): Tables =>
  Object.fromEntries(TABLES.map((t) => [t.name, [] as Row[]])) as unknown as Tables;

export const DEFAULT_PARAMS: [string, string | number][] = [
  ['Universite', 'Université Ibn Zohr'],
  ['Etablissement', 'Faculté des Sciences Appliquées de Taroudant'],
  ['Annee universitaire', '2026-2027'],
  ['Session active', 'Automne'],
  ['Session', 'Automne — session normale'],
  ['Debut session', '2027-01-04'],
  ['Annees matin', '1,3'],
  ['Horaires', '08:30-10:00,10:30-12:00,14:00-15:30,16:00-17:30'],
];

export const param = (t: Tables, key: string): string =>
  String(t.Parametres.find((r) => r.Cle === key)?.Valeur ?? DEFAULT_PARAMS.find((p) => p[0] === key)?.[1] ?? '');

export const yearOf = (semester: number | string) => Math.ceil(Number(semester) / 2);
export const morningYears = (t: Tables) => param(t, 'Annees matin').split(',').map(Number);
export const isMorning = (start: string | number) => String(start) < '12:00';

/**
 * Whether a slot belongs to the "morning" years (S1 and S5). On a day with no morning
 * slot (Saturday), its first slot (CR3) takes their turn and the later one (CR4) is S3's.
 */
export function isMorningTurn(t: Tables, slot: Row): boolean {
  const day = t.Creneaux.filter((c) => Number(c.Jour) === Number(slot.Jour));
  if (day.some((c) => isMorning(c.Debut))) return isMorning(slot.Debut);
  return !day.some((c) => String(c.Debut) < String(slot.Debut));
}

/** Modules whose note says 2H sit in the second slot of their half-day (CR2 in the morning, CR4 in the afternoon). */
export const isLong = (m: Row) => /\b2\s*h\b/i.test(String(m.Note ?? ''));
export const isLateSlot = (slot: Row) => /C[24]$/.test(String(slot.ID));

/** Prerequisite links [prerequisite, module] between modules of the session (same filière). */
export function prereqLinks(t: Tables): [string, string][] {
  const ids = new Set(sessionModules(t).map((m) => String(m.ID)));
  return t.Prerequis.filter((r) => ids.has(String(r.Module)) && ids.has(String(r.Prerequis)))
    .map((r) => [String(r.Prerequis), String(r.Module)] as [string, string]);
}

/** Why two modules of one filière may not share a slot, or null if they may. */
export function clash(t: Tables, a: Row, b: Row): string | null {
  if (a.Filiere !== b.Filiere) return null;
  if (a.Semestre === b.Semestre) return 'la promotion a déjà un examen';
  const mornings = morningYears(t);
  return mornings.includes(yearOf(a.Semestre)) !== mornings.includes(yearOf(b.Semestre))
    ? `conflit S${a.Semestre} / S${b.Semestre} (étudiants avec modules non validés)` : null;
}

/** Modules examined in the active session: odd semesters in autumn, even ones in spring. */
export const sessionModules = (t: Tables): Row[] => {
  const parity = param(t, 'Session active').toLowerCase().startsWith('p') ? 0 : 1;
  return t.Modules.filter((m) => Number(m.Semestre) % 2 === parity);
};

/**
 * Modules with the same name in one semester are one exam paper, whatever the filière, the code
 * or the responsible: accents, plurals and a final "1" are ignored (Anglais = Anglais 1).
 */
export const paperKey = (m: Row): string => {
  const name = String(m.Intitule).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/s\b/g, '').trim().replace(/ 1$/, '');
  return `${m.Semestre}|${name}`;
};

export function slotLabel(t: Tables, idCreneau: string): string {
  const c = t.Creneaux.find((r) => r.ID === idCreneau);
  if (!c) return idCreneau;
  return `${dayLabel(t, Number(c.Jour))} · ${c.Debut}–${c.Fin}`;
}

export function dayLabel(t: Tables, day: number): string {
  const date = t.Creneaux.find((r) => Number(r.Jour) === day && r.Date)?.Date;
  if (!date) return `Jour ${day}`;
  const d = new Date(`${date}T12:00:00`);
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "08:30-10:00,…": CR1 to CR4, in order and without overlap; null if not so. */
export function parseHours(hours: string): [string, string][] | null {
  const times = hours.split(',').map((h) => h.trim().split('-') as [string, string]);
  const flat = times.flat();
  const ok = times.length === 4 && flat.length === 8 && flat.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x))
    && flat.every((x, i) => i === 0 || (i % 2 ? x > flat[i - 1] : x >= flat[i - 1]));
  return ok ? times : null;
}

/** Exam days are Monday, Wednesday, Friday and Saturday; Saturday morning is already taken. */
export function buildSlots(start: string, hours = String(DEFAULT_PARAMS.find((p) => p[0] === 'Horaires')![1]), days = 4): Row[] {
  const times = parseHours(hours);
  if (!times) throw new Error(`Horaires invalides : ${hours}`);
  const date = new Date(`${start}T12:00:00Z`);
  const rows: Row[] = [];
  for (let jour = 1; jour <= days; date.setUTCDate(date.getUTCDate() + 1)) {
    const weekday = date.getUTCDay();
    if (![1, 3, 5, 6].includes(weekday)) continue;
    times.forEach(([Debut, Fin], i) => {
      if (weekday === 6 && i < 2) return;
      rows.push({ ID: `J${jour}C${i + 1}`, Jour: jour, Debut, Fin, Date: date.toISOString().slice(0, 10) });
    });
    jour++;
  }
  return rows;
}
