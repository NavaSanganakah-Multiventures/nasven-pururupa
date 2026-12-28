import type { Metadata, Viewport } from 'next';
import {
  Noto_Sans_Devanagari,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
} from 'next/font/google';
import './globals.css';

const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-devanagari',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#1e3a5f',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'NASVEN Pururupa — नस्वेन पुरुरूपा',
  description: 'सरल, आधुनिक AI मीडिया निर्माण एवं संपादन वेब ऐप (Phase 1)',
  openGraph: {
    title: 'NASVEN Pururupa — नस्वेन पुरुरूपा',
    description: 'सरल, आधुनिक AI मीडिया निर्माण एवं संपादन वेब ऐप (Phase 1)',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NASVEN Pururupa — नस्वेन पुरुरूपा',
    description: 'सरल, आधुनिक AI मीडिया निर्माण एवं संपादन वेब ऐप (Phase 1)',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Pururupa',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="hi"
      className={`${devanagari.variable} ${jakarta.variable} ${jetbrains.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans bg-[#f6f7f9] text-slate-900 min-h-screen overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
