import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Club Pro',
  description: 'Private club operations platform.',
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
};

const themeScript = `(function(){try{var s=localStorage.getItem('clubpro-theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen bg-white font-sans text-neutral-950 antialiased dark:bg-[#0A0A0A] dark:text-neutral-50">
        {children}
      </body>
    </html>
  );
}
