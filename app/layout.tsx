import type { Metadata } from 'next';
import AppProviders from './providers';
import '../src/index.css';

export const metadata: Metadata = {
  title: 'Savani Clinic — Clinic Management System',
  description:
    'Complete healthcare management system for Savani Clinic with real-time Doctor and Receptionist dashboards, rule-based WhatsApp appointment booking, digital prescriptions, pharmacy inventory, and financial analytics.',
  openGraph: {
    title: 'Savani Clinic — Clinic Management System',
    description:
      'Complete healthcare management system for Savani Clinic with real-time Doctor and Receptionist dashboards, rule-based WhatsApp appointment booking, digital prescriptions, pharmacy inventory, and financial analytics.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-[#F7F9FC] text-[#253247] antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
