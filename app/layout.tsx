import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Posto360 | RH - Documentacao',
  description: 'MVP de Documentacao de RH integrado com Assinafy - Rede Pedra Branca',
};

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/documentos', label: 'Documentos' },
  { href: '/documentos/novo', label: 'Nova solicitacao' },
  { href: '/configuracao', label: 'Configuracao' },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <div className="min-h-screen flex flex-col">
          <header className="border-b border-slate-200 bg-white">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold text-slate-900">Posto360</span>
                <span className="text-sm text-slate-400">|</span>
                <span className="text-sm font-medium text-slate-600">RH 360 &middot; Documentacao</span>
              </div>
              <nav className="flex gap-1">
                {NAV_ITEMS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="px-3 py-1.5 text-sm font-medium text-slate-600 rounded-md hover:bg-slate-100 hover:text-slate-900"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
          </header>
          <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6">{children}</main>
          <footer className="border-t border-slate-200 bg-white py-3">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-xs text-slate-400">
              Rede Pedra Branca &mdash; Quem conhece, confia! &middot; MVP 1.0
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
