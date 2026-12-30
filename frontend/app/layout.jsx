import { Plus_Jakarta_Sans } from 'next/font/google';
import localFont from 'next/font/local';
import { QueryProvider } from '@/providers/QueryProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { MaintenanceGate } from '@/components/MaintenanceGate';
import { AppToaster, ServiceWorkerRegister } from '@/components/layout/AppChrome';
import { ConfirmHost } from '@/components/ui/confirm';
import { PREFS_BOOT_SCRIPT } from '@/lib/preferences';
import { UI_BOOT_SCRIPT } from '@/lib/uiVersion';
import './globals.css';

// Plus Jakarta Sans: readable at small table sizes, with tabular figures for counts and phone numbers.
// Inter: the 3.0 and sign-in typeface. Served from this app, so it never depends on reaching Google Fonts.
const inter = localFont({ src: './fonts/inter-latin.woff2', weight: '100 900', variable: '--font-inter', display: 'swap' });
const sans = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans', display: 'swap' });

export const metadata = {
  title: { default: 'RMW CRM', template: '%s · RMW CRM' },
  description: 'Centralised lead management for MPF, RMW and CT',
  applicationName: 'RMW CRM',
  icons: { icon: '/rmw-logo.png', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'RMW CRM', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

// viewport-fit=cover lets the app draw under the notch; safe-area insets in CSS keep content clear of it.
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0b1734',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        {/* Personal Appearance settings, applied before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: UI_BOOT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
        <MaintenanceGate />
        <AppToaster />
        <ConfirmHost />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
