import { redirect } from 'next/navigation';

export default function NewInvoiceRedirectPage() {
  redirect('/invoices?tab=create');
}
