'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { BookOpen, CalendarDays, Database, FileText, GraduationCap, LayoutDashboard, Moon, RefreshCw, Search, Sun, Users } from 'lucide-react';
import type { Data, Issue } from '@/lib/schema';

export type State = Data & { version: string; issues: Issue[]; path: string };

interface Store {
  state: State;
  busy: boolean;
  reload: () => Promise<void>;
  send: (url: string, method: 'PUT' | 'POST', body: object) => Promise<boolean>;
}

const Context = createContext<Store | null>(null);
export const useStore = () => useContext(Context)!;

const NAV = [
  ['/', 'Tableau de bord', LayoutDashboard],
  ['/donnees', 'Données', Database],
  ['/effectifs', 'Effectifs', Users],
  ['/planning', 'Planning', CalendarDays],
  ['/documents', 'Documents', FileText],
  ['/echanges', 'Import / Export', RefreshCw],
] as const;

/** Ctrl+K: jump to a page or switch the theme. */
function Palette({ onClose, dark, toggle }: { onClose: () => void; dark: boolean; toggle: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const entries: [string, string, () => void][] = [
    ...NAV.map(([href, label]) => [label, 'Page', () => router.push(href)] as [string, string, () => void]),
    ['Guide', 'Page', () => window.open('/guide', '_blank')],
    [dark ? 'Thème clair' : 'Thème sombre', 'Action', toggle],
  ];
  const shown = entries.filter(([label]) => label.toLowerCase().includes(query.toLowerCase()));
  const run = (i: number) => { shown[i]?.[2](); onClose(); };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="card palette" role="dialog" aria-label="Recherche" onMouseDown={(e) => e.stopPropagation()}>
        <input autoFocus placeholder="Aller à une page…" value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(a + 1, shown.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter') run(at);
          }} />
        {shown.length ? <ul>{shown.map(([label, hint], i) => (
          <li key={label}><button className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onClick={() => run(i)}>{label}<small>{hint}</small></button></li>
        ))}</ul> : <p className="none">Aucun résultat.</p>}
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [state, setState] = useState<State>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const [palette, setPalette] = useState(false);

  // Theme: saved choice, else the system's. The class is set early by a script in the layout.
  useEffect(() => { setDark(document.documentElement.classList.contains('dark')); }, []);
  const toggle = useCallback(() => {
    setDark((d) => {
      document.documentElement.classList.toggle('dark', !d);
      try { localStorage.setItem('examplan-theme', d ? 'light' : 'dark'); } catch { /* private mode */ }
      return !d;
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const reload = useCallback(async () => {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setState(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // Re-read the workbook on every page change and when coming back from Excel.
  useEffect(() => { setError(''); reload(); }, [path, reload]);
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  const send: Store['send'] = async (url, method, body) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, version: state?.version }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      await reload();
      setBusy(false);
    }
  };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="inner">
          <Link href="/" className="logo"><i><GraduationCap size={19} /></i>ExamPlan</Link>
          <button className="search" onClick={() => setPalette(true)} aria-label="Rechercher"><Search size={15} /><span>Aller à…</span><kbd>Ctrl K</kbd></button>
          <span className="spacer" />
          <button className="icon" onClick={toggle} aria-label={dark ? 'Thème clair' : 'Thème sombre'} title={dark ? 'Thème clair' : 'Thème sombre'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        </div>
        <nav className="topnav" aria-label="Navigation">
          {NAV.map(([href, label, Icon]) => (
            <Link key={href} href={href} className={`nav ${path === href ? 'active' : ''}`}><Icon size={16} />{label}</Link>
          ))}
          <a className="nav guide" href="/guide" target="_blank"><BookOpen size={16} />Guide</a>
        </nav>
      </header>
      <main className="main">
        {error && <div className="alert error" role="alert">{error}</div>}
        {state ? <Context.Provider value={{ state, busy, reload, send }}>{children}</Context.Provider>
          : !error && <p className="muted">Lecture du classeur Excel…</p>}
      </main>
      <footer className="signature">ExamPlan — conçu et développé par <b>Hicham Boudouch</b> · Crafted by Hicham Boudouch</footer>
      {palette && <Palette onClose={() => setPalette(false)} dark={dark} toggle={toggle} />}
    </div>
  );
}
