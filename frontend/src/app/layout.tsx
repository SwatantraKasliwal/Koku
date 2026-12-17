import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Poppins } from 'next/font/google';
import { APP_NAME } from '@/lib/version';
import './globals.css';

// Self-hosted at build time, so it is there offline. latin-ext carries the ₹ sign.
const poppins = Poppins({
  weight: ['400', '500', '600'],
  subsets: ['latin', 'latin-ext'],
  variable: '--font-poppins',
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: 'Notes, food and money in one place',
  manifest: '/manifest.json',
  icons: { icon: '/icons/icon.svg', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: APP_NAME },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // Shrink the page for the on-screen keyboard instead of covering it.
  interactiveWidget: 'resizes-content',
  themeColor: '#000000',
};

// Set the theme before first paint, so a dark page never flashes white.
const THEME = `(function(){try{var t=localStorage.getItem('notepad_theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=d?'#000000':'#F7F7F5'}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" className={poppins.variable} suppressHydrationWarning>
      <body>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME }} />
        {children}
      </body>
    </html>
  );
}
