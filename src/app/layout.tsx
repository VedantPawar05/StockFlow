import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BharatStock — Industrial Stock & GST Billing',
  description: 'Track stock, calculate GST, and manage payments for manufacturers and traders',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-50 antialiased text-slate-900 selection:bg-sky-100 selection:text-sky-900">
        {children}
      </body>
    </html>
  );
}
