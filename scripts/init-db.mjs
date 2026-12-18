// ExamPlan — created by Hicham Boudouch.
// Creates the Excel database.
//   node scripts/init-db.mjs          blank workbook (all sheets, headers only)
//   node scripts/init-db.mjs --demo   anonymised demo data with a generated planning
// The file goes to $EXAMPLAN_DB, or ./ExamPlan.xlsx. It never overwrites an existing file.
import { existsSync } from 'node:fs';
import { update, DB_PATH } from '../lib/db.ts';
import { buildWorkbook } from '../lib/workbook.ts';
import { generate } from '../lib/engine.ts';
import { validate } from '../lib/validate.ts';
import { buildSlots, DEFAULT_PARAMS, emptyTables } from '../lib/schema.ts';
import { writeFile } from 'node:fs/promises';

if (existsSync(DB_PATH)) { console.log('Already exists, nothing done:', DB_PATH); process.exit(0); }
const demo = process.argv.includes('--demo');
const tables = emptyTables();
tables.Parametres = DEFAULT_PARAMS.map(([Cle, Valeur]) => ({ Cle, Valeur }));

if (demo) {
  const filieres = [['INF', 'Informatique'], ['BIO', 'Biologie'], ['CHI', 'Chimie']];
  tables.Filieres = filieres.map(([ID, Nom]) => ({ ID, Nom }));
  tables.Professeurs = Array.from({ length: 24 }, (_, i) => ({
    ID: `ENS${String(i + 1).padStart(3, '0')}`, Nom: `Professeur ${i + 1}`, Type: 'Permanent', 'Charge max': 100, Email: '',
  }));
  tables.Locaux = [
    ...[1, 2].map((n) => ({ ID: `A${n}`, Nom: `Amphi ${n}`, Capacite: 110, Surveillants: 3, Batiment: '', Priorite: 1 })),
    ...Array.from({ length: 8 }, (_, i) => ({ ID: `TD${i + 1}`, Nom: `Salle TD ${i + 1}`, Capacite: 40, Surveillants: 2, Batiment: '', Priorite: 2 })),
  ];
  tables.Creneaux = buildSlots('2027-01-04');
  let p = 0;
  filieres.forEach(([f]) => [1, 3, 5].forEach((semester) => {
    for (let i = 1; i <= 7; i++) {
      const Code = `M${Math.ceil(semester / 2)}${semester}${i}`;
      tables.Modules.push({
        ID: `${f}-${Code}`, Filiere: f, Semestre: semester, Intitule: `Module ${f} S${semester}-${i}`,
        Effectif: f === 'INF' ? 90 : 45, Responsable: tables.Professeurs[p++ % 24].ID, Code, Note: '',
      });
      // Chain: module i of S1 -> module i of S3 -> module i of S5 (same day).
      if (semester > 1) tables.Prerequis.push({ Module: `${f}-${Code}`, Prerequis: `${f}-M${Math.ceil((semester - 2) / 2)}${semester - 2}${i}`.replace('M0', 'M1') });
    }
  }));
  tables.Prerequis = tables.Prerequis.map((r) => ({ Module: r.Module, Prerequis: String(r.Prerequis) }));
  const errors = validate(tables);
  if (errors.length) throw new Error(errors.slice(0, 10).join('\n'));
  const planning = generate(tables);
  console.log(`${tables.Modules.length} modules, ${planning.exams.length} exams planned`);
  await writeFile(DB_PATH, await buildWorkbook({ tables, ...planning }));
} else {
  await writeFile(DB_PATH, await buildWorkbook({ tables, exams: [], conflicts: [] }));
}
console.log('Database created:', DB_PATH);
