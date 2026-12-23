import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import {
  Allura, Caveat, Courier_Prime, Dancing_Script, Inter, JetBrains_Mono, Kalam, Lora, Manrope, Merriweather, Playfair_Display, Poppins,
} from 'next/font/google';
import { PREPAINT } from '@/lib/appearance';
import { APP_NAME } from '@/lib/version';
import './globals.css';

// Self-hosted at build time, so they are there offline. latin-ext carries the ₹ sign where a font has it.
// Only Poppins, the default, is preloaded: the browser fetches any other once the page is drawn in it.
const poppins = Poppins({ weight: ['400', '500', '600'], subsets: ['latin', 'latin-ext'], variable: '--font-poppins' });
// next/font reads these at build time: each option has to be written out in full.
const inter = Inter({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-inter' });
const lora = Lora({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-lora' });
const playfair = Playfair_Display({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-playfair' });
const courier = Courier_Prime({ weight: ['400', '700'], subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-courier' });
const caveat = Caveat({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-caveat' });
const dancing = Dancing_Script({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-dancing' });
const allura = Allura({ weight: '400', subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-allura' });
const merri = Merriweather({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-merri' });
const jetbrains = JetBrains_Mono({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-jetbrains' });
const kalam = Kalam({ weight: ['400', '700'], subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-kalam' });
const manrope = Manrope({ subsets: ['latin', 'latin-ext'], preload: false, variable: '--font-manrope' });
const fonts = [poppins, inter, lora, playfair, courier, caveat, dancing, allura, merri, jetbrains, kalam, manrope];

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

// Paper, font and light or dark are set before first paint, so the page never flashes another look.

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" className={fonts.map(f => f.variable).join(' ')} suppressHydrationWarning>
      <body>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PREPAINT }} />
        {children}
      </body>
    </html>
  );
}
