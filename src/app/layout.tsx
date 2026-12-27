import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { Sidebar } from '@/components/Sidebar';
import { AutoSyncProvider } from '@/components/AutoSyncProvider';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'ChessDB — Personal Chess Coach & Analytics',
  description:
    'Chess.com-style personal database, Stockfish 19 Game Review, KID/KIA stats, blunder trainer, and AI Coach.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#302e2b] text-white font-sans">
        <Sidebar />
        <AutoSyncProvider />
        <div className="min-h-screen md:pl-[166px]">
          <main className="mx-auto w-full max-w-[1260px] px-4 py-5">{children}</main>
        </div>
      </body>
    </html>
  );
}
