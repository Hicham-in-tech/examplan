<div align="center">

# 🎓 ExamPlan

### Exam timetabling for a university faculty, with **Excel as the database**

Generate, check and adjust the exam calendar · prerequisite chains · drag and drop · Excel and PDF exports

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Excel](https://img.shields.io/badge/Database-Excel-217346?logo=microsoftexcel&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

**Created by [Hicham Boudouch](https://github.com/Hicham-in-tech)**

<img src="docs/screenshots/planning.png" alt="Planning page with drag and drop" width="100%">

</div>

> [!NOTE]
> All data in the screenshots is **anonymised demo data** (`ENS001`, `Module INF S1-1`…). The repository contains
> no real names, and no real database.

---

## ✨ Features

| | |
|---|---|
| 📗 **Excel is the database** | One `ExamPlan.xlsx`: open it, edit it, send it. Atomic writes and 30 automatic backups. |
| 🔗 **Prerequisite chains (rule 1)** | A module and its prerequisites sit on the same day: S1 and S5 in the morning, S3 in the afternoon. |
| 🧮 **Rule board** | Every rule is checked live: hard rules (professor, room, promotion, students) and soft ones (same-name modules together, professors on one day, 2H modules in CR2/CR4). |
| 🖱️ **Drag and drop** | Move an exam, see the broken rules before you drop, Undo / Redo, *Réparer* and proposals. |
| 📥 **Import by Excel templates** | A template per table, a full template, and four import modes: add, update / fix, add + update, replace. |
| 📤 **Exports** | Excel (calendar, professors, minutes, colours, “old design”), PDF, SQL script, JSON. |
| 🌗 **Modern UI** | Responsive, dark mode, `Ctrl + K` command palette. |

## 🖼️ Screenshots

| Dashboard | Data |
|---|---|
| <img src="docs/screenshots/dashboard.png"> | <img src="docs/screenshots/donnees.png"> |

| Import by Excel template | Import / export |
|---|---|
| <img src="docs/screenshots/import-excel.png"> | <img src="docs/screenshots/echanges.png"> |

## 📥 Importing data with Excel

On **Données**, every table has an **Importer Excel** button:

1. **Install the template** of that table (or the **full template** with all tables). The sheet *Lisez-moi* lists each column, its format and an example.
2. Fill the green sheet from row 2.
3. Choose a mode, press **Vérifier** (nothing changes yet), then **Appliquer**.

| Mode | What it does |
|---|---|
| **Ajouter** | Adds rows with a new ID; existing IDs are skipped. |
| **Mettre à jour / corriger** | Updates existing rows by ID. An empty cell keeps the current value, so a file with only `ID` and one column fixes just that column. |
| **Ajouter + mettre à jour** | Both at once. |
| **Remplacer la table** | The file replaces the whole table (a backup is made first). |

A full workbook can also be imported from **Import / Export**. Everything is validated first, and an import that would introduce a new error is refused.

## 🚀 Quick start

Requires Node.js 22+ (tested on 26).

```bash
npm install
node scripts/init-db.mjs --demo     # anonymised demo workbook (or without --demo for a blank one)
npm run build
npm start                           # http://127.0.0.1:3000
```

The database is `./ExamPlan.xlsx`; set `EXAMPLAN_DB=/path/to/file.xlsx` to use another file.
Close the file in Excel before saving from the application.

## 🧩 How the planner works

- `lib/chains.ts` cuts every filière into **chains** (S1 → S3 → S5 modules linked by prerequisites) and places each chain with simulated annealing; S1 and S5 share a morning slot, S3 takes the afternoon of the same day.
- `lib/rules.ts` is the single list of rules, used by the planner, the drag-and-drop checks and the rule board.
- `lib/engine.ts` generates, repairs and audits; `lib/workbook.ts` reads and writes the workbook.

## 🗂️ Structure

```
app/            pages and API routes (Next.js App Router)
components/     shell, import dialog
lib/            schema, rules, planner, workbook, exports
scripts/        init-db.mjs (blank or demo workbook)
data/templates/ blank import template
```

## 👤 Author

**Hicham Boudouch** — designed and developed ExamPlan. Released under the [MIT License](LICENSE); please keep the copyright notice and the author's name.
