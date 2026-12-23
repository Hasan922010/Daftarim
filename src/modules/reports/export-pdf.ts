import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Customer } from '@/modules/customers';
import type { Transaction } from '@/modules/ledger';
import { formatCurrency, formatShortDate, todayKey } from '@/shared/lib/format';
import { saveFile } from '@/shared/lib/save-file';
import type { DashboardSummary } from './analytics.service';

export async function exportDailyZReportPdf(
  shopName: string,
  summary: DashboardSummary
): Promise<string> {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(`${shopName} — Kunlik Z-Hisobot`, 14, 18);
  doc.setFontSize(10);
  doc.text(`Sana: ${todayKey()}`, 14, 25);

  autoTable(doc, {
    startY: 32,
    head: [['Korsatkich', 'UZS', 'USD']],
    body: [
      ['Bugungi savdo', formatCurrency(summary.todaySalesUZS, 'UZS'), formatCurrency(summary.todaySalesUSD, 'USD')],
      ['Bugungi yalpi foyda', formatCurrency(summary.todayProfitUZS, 'UZS'), formatCurrency(summary.todayProfitUSD, 'USD')],
      ['Mijozlardan haqqim', formatCurrency(summary.customerDebtUZS, 'UZS'), formatCurrency(summary.customerDebtUSD, 'USD')],
      ['Yetkazib beruvchilarga qarzim', formatCurrency(summary.supplierDebtUZS, 'UZS'), formatCurrency(summary.supplierDebtUSD, 'USD')],
      ['Sof balans', formatCurrency(summary.netBalanceUZS, 'UZS'), formatCurrency(summary.netBalanceUSD, 'USD')],
    ],
  });

  const fileName = `daftarim-z-hisobot-${todayKey()}.pdf`;
  await saveFile(fileName, doc.output('blob'), 'application/pdf');
  return fileName;
}

export async function exportCustomerSverkaPdf(
  shopName: string,
  customer: Customer,
  transactions: Transaction[],
  balanceUZS: number,
  balanceUSD: number
): Promise<string> {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(`${shopName} — Mijoz sverkasi`, 14, 18);
  doc.setFontSize(11);
  doc.text(`Mijoz: ${customer.name} ${customer.phone ? `(${customer.phone})` : ''}`, 14, 26);
  doc.text(
    `Joriy balans: ${formatCurrency(balanceUZS, 'UZS')} | ${formatCurrency(balanceUSD, 'USD')}`,
    14,
    33
  );

  autoTable(doc, {
    startY: 40,
    head: [['Sana', 'Turi', 'Summa', 'Muddat', 'Izoh']],
    body: transactions.map((t) => [
      formatShortDate(t.createdAt),
      t.type === 'debt' ? 'Nasiya' : t.type === 'payment' ? "To'lov" : 'Tuzatish',
      formatCurrency(t.amount, t.currency),
      formatShortDate(t.dueDate),
      t.note ?? '',
    ]),
  });

  const safeName = customer.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-');
  const fileName = `sverka-${safeName}-${todayKey()}.pdf`;
  await saveFile(fileName, doc.output('blob'), 'application/pdf');
  return fileName;
}
