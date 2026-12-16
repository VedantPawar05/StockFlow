import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/Toast';

export const metadata: Metadata = {
  title: 'StockFlow — Industrial Inventory & GST Billing',
  description:
    'Industrial inventory management, GST invoicing, party ledgers, and payment tracking for Indian manufacturers and distributors.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-light-surface text-light-on-surface font-body antialiased selection:bg-light-surface-variant selection:text-light-primary">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
