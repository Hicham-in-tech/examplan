// ExamPlan — created by Hicham Boudouch.
// MySQL 8 script: schema + data, to feed the future platform from the Excel database.
import type { Data, Row } from './schema.ts';

const q = (v: unknown) =>
  v === '' || v == null ? 'NULL'
    : typeof v === 'number' ? String(v)
      : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;

const SCHEMA = `CREATE TABLE filieres (id VARCHAR(32) PRIMARY KEY, nom VARCHAR(190) NOT NULL);
CREATE TABLE professeurs (id VARCHAR(32) PRIMARY KEY, nom VARCHAR(190) NOT NULL, type ENUM('Permanent','Vacataire') NOT NULL, charge_max INT NOT NULL, email VARCHAR(190));
CREATE TABLE modules (id VARCHAR(32) PRIMARY KEY, filiere_id VARCHAR(32) NOT NULL, semestre INT NOT NULL, intitule VARCHAR(190) NOT NULL, effectif INT NOT NULL, responsable_id VARCHAR(32), code VARCHAR(16) NOT NULL,
  FOREIGN KEY (filiere_id) REFERENCES filieres(id), FOREIGN KEY (responsable_id) REFERENCES professeurs(id));
CREATE TABLE locaux (id VARCHAR(32) PRIMARY KEY, nom VARCHAR(190) NOT NULL, capacite INT NOT NULL, surveillants INT NOT NULL, batiment VARCHAR(190), priorite INT);
CREATE TABLE creneaux (id VARCHAR(32) PRIMARY KEY, jour INT NOT NULL, debut TIME NOT NULL, fin TIME NOT NULL, date_examen DATE);
CREATE TABLE etudiants (id VARCHAR(64) PRIMARY KEY, nom VARCHAR(190), filiere_id VARCHAR(32), semestre INT,
  FOREIGN KEY (filiere_id) REFERENCES filieres(id));
CREATE TABLE inscriptions (etudiant_id VARCHAR(64), module_id VARCHAR(32), PRIMARY KEY (etudiant_id, module_id),
  FOREIGN KEY (etudiant_id) REFERENCES etudiants(id), FOREIGN KEY (module_id) REFERENCES modules(id));
CREATE TABLE eligibilite (module_id VARCHAR(32), professeur_id VARCHAR(32), PRIMARY KEY (module_id, professeur_id),
  FOREIGN KEY (module_id) REFERENCES modules(id), FOREIGN KEY (professeur_id) REFERENCES professeurs(id));
CREATE TABLE prerequis (module_id VARCHAR(32), prerequis_id VARCHAR(32), PRIMARY KEY (module_id, prerequis_id),
  FOREIGN KEY (module_id) REFERENCES modules(id), FOREIGN KEY (prerequis_id) REFERENCES modules(id));
CREATE TABLE indisponibilites (type ENUM('Professeur','Local') NOT NULL, ressource_id VARCHAR(32), creneau_id VARCHAR(32), PRIMARY KEY (type, ressource_id, creneau_id),
  FOREIGN KEY (creneau_id) REFERENCES creneaux(id));
CREATE TABLE parametres (cle VARCHAR(64) PRIMARY KEY, valeur VARCHAR(255));
CREATE TABLE examens (module_id VARCHAR(32) PRIMARY KEY, creneau_id VARCHAR(32) NOT NULL,
  FOREIGN KEY (module_id) REFERENCES modules(id), FOREIGN KEY (creneau_id) REFERENCES creneaux(id));
CREATE TABLE examen_locaux (module_id VARCHAR(32), local_id VARCHAR(32), effectif INT NOT NULL, PRIMARY KEY (module_id, local_id),
  FOREIGN KEY (module_id) REFERENCES examens(module_id), FOREIGN KEY (local_id) REFERENCES locaux(id));
CREATE TABLE surveillances (module_id VARCHAR(32), local_id VARCHAR(32), professeur_id VARCHAR(32), PRIMARY KEY (module_id, local_id, professeur_id),
  FOREIGN KEY (module_id, local_id) REFERENCES examen_locaux(module_id, local_id), FOREIGN KEY (professeur_id) REFERENCES professeurs(id));`;

const DROP_ORDER = ['surveillances', 'examen_locaux', 'examens', 'parametres', 'indisponibilites', 'prerequis', 'eligibilite', 'inscriptions', 'etudiants', 'creneaux', 'locaux', 'modules', 'professeurs', 'filieres'];

export function toSql({ tables: t, exams }: Data): string {
  const out: string[] = [
    '-- ExamPlan : export MySQL 8 généré depuis le classeur Excel.',
    '-- Attention : ce script REMPLACE les tables ExamPlan existantes.',
    'SET NAMES utf8mb4;',
    ...DROP_ORDER.map((n) => `DROP TABLE IF EXISTS ${n};`),
    SCHEMA,
    'START TRANSACTION;',
  ];
  const insert = (name: string, rows: unknown[][]) => {
    if (rows.length) out.push(`INSERT INTO ${name} VALUES\n  ${rows.map((r) => `(${r.map(q).join(', ')})`).join(',\n  ')};`);
  };
  const pick = (rows: Row[], keys: string[]) => rows.map((r) => keys.map((k) => r[k]));
  insert('filieres', pick(t.Filieres, ['ID', 'Nom']));
  insert('professeurs', pick(t.Professeurs, ['ID', 'Nom', 'Type', 'Charge max', 'Email']));
  insert('modules', pick(t.Modules, ['ID', 'Filiere', 'Semestre', 'Intitule', 'Effectif', 'Responsable', 'Code']));
  insert('locaux', pick(t.Locaux, ['ID', 'Nom', 'Capacite', 'Surveillants', 'Batiment', 'Priorite']));
  insert('creneaux', pick(t.Creneaux, ['ID', 'Jour', 'Debut', 'Fin', 'Date']));
  // Students referenced only by an enrolment still get a row, so the foreign key holds.
  const known = new Set(t.Etudiants.map((r) => String(r.ID)));
  const extra = [...new Set(t.Inscriptions.map((r) => String(r.Etudiant)))].filter((s) => !known.has(s));
  insert('etudiants', [...pick(t.Etudiants, ['ID', 'Nom', 'Filiere', 'Semestre']), ...extra.map((s) => [s, '', '', ''])]);
  insert('inscriptions', pick(t.Inscriptions, ['Etudiant', 'Module']));
  insert('eligibilite', pick(t.Eligibilite, ['Module', 'Professeur']));
  insert('prerequis', pick(t.Prerequis, ['Module', 'Prerequis']));
  insert('indisponibilites', pick(t.Indisponibilites, ['Type', 'ID', 'Creneau']));
  insert('parametres', pick(t.Parametres, ['Cle', 'Valeur']));

  // Rows of an outdated planning that point to deleted data are left out.
  const ids = (rows: Row[]) => new Set(rows.map((r) => String(r.ID)));
  const [mods, slots, rooms, profs] = [ids(t.Modules), ids(t.Creneaux), ids(t.Locaux), ids(t.Professeurs)];
  const valid = exams.filter((e) => mods.has(e.module) && slots.has(e.creneau));
  insert('examens', valid.map((e) => [e.module, e.creneau]));
  const used = valid.flatMap((e) => e.rooms.filter((r) => rooms.has(r.local)).map((r) => ({ module: e.module, ...r })));
  insert('examen_locaux', used.map((r) => [r.module, r.local, r.effectif]));
  insert('surveillances', used.flatMap((r) => r.profs.filter((p) => profs.has(p)).map((p) => [r.module, r.local, p])));
  out.push('COMMIT;', '');
  return out.join('\n');
}
