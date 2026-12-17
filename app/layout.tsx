import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'ExamPlan — gestion des examens',
  authors: [{ name: 'Hicham Boudouch' }],
  creator: 'Hicham Boudouch',
  other: { copyright: '© Hicham Boudouch' },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('examplan-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}" }} /></head>
      <body><Shell>{children}</Shell></body>
    </html>
  );
}
