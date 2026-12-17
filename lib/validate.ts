// ExamPlan — created by Hicham Boudouch.
import { TABLES, type Tables } from './schema.ts';

export function validate(t: Tables): string[] {
  const errors: string[] = [];
  const ids = new Map<string, Set<string>>();
  for (const def of TABLES) if (def.id) ids.set(def.name, new Set(t[def.name].map((r) => String(r.ID))));

  for (const def of TABLES) {
    const seen = new Set<string>();
    t[def.name].forEach((row, i) => {
      const at = `${def.label}, ligne ${i + 2}`;
      for (const col of def.columns) {
        const v = String(row[col.key] ?? '').trim();
        if (!v) { if (col.required) errors.push(`${at} : « ${col.label} » est obligatoire`); continue; }
        if (col.type === 'int' && !/^\d+$/.test(v)) errors.push(`${at} : « ${col.label} » doit être un entier positif (${v})`);
        if (col.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) errors.push(`${at} : heure invalide (${v}), format HH:MM`);
        if (col.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) errors.push(`${at} : date invalide (${v}), format AAAA-MM-JJ`);
        if (col.type === 'enum' && !col.options!.includes(v)) errors.push(`${at} : « ${col.label} » doit être ${col.options!.join(' ou ')}`);
        if (col.type === 'ref') {
          const target = col.ref === 'Ressource' ? (row.Type === 'Local' ? 'Locaux' : 'Professeurs') : col.ref!;
          if (!ids.get(target)?.has(v)) errors.push(`${at} : « ${v} » n’existe pas dans ${target}`);
        }
      }
      // Unique key: the ID, or the whole row for link tables.
      const key = def.id ? String(row.ID) : def.name === 'Parametres' ? String(row.Cle) : def.columns.map((c) => row[c.key]).join('|');
      if (seen.has(key)) errors.push(`${at} : doublon (${key})`);
      seen.add(key);
    });
  }

  const students = ids.get('Etudiants')!;
  if (students.size)
    for (const r of t.Inscriptions)
      if (!students.has(String(r.Etudiant))) errors.push(`Inscriptions : étudiant « ${r.Etudiant} » absent de la liste des étudiants`);

  const byStart = [...t.Creneaux].sort((a, b) => Number(a.Jour) - Number(b.Jour) || String(a.Debut).localeCompare(String(b.Debut)));
  byStart.forEach((c, i) => {
    if (String(c.Fin) <= String(c.Debut)) errors.push(`Créneau ${c.ID} : la fin doit suivre le début`);
    const next = byStart[i + 1];
    if (next && Number(next.Jour) === Number(c.Jour) && String(next.Debut) < String(c.Fin))
      errors.push(`Créneaux ${c.ID} et ${next.ID} : chevauchement`);
  });
  return errors;
}
