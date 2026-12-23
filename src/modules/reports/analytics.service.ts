import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService } from '@/modules/ledger';
import { salesService } from '@/modules/sales';
import { localDateKey, todayKey } from '@/shared/lib/format';

export interface DailyChartPoint {
  date: string;
  label: string;
  salesUZS: number;
  profitUZS: number;
  debtUZS: number;
  paidUZS: number;
}

export interface DashboardSummary {
  todaySalesUZS: number;
  todayProfitUZS: number;
  todaySalesUSD: number;
  todayProfitUSD: number;
  customerDebtUZS: number;
  customerDebtUSD: number;
  supplierDebtUZS: number;
  supplierDebtUSD: number;
  supplierAdvanceUZS: number;
  supplierAdvanceUSD: number;
  netBalanceUZS: number;
  netBalanceUSD: number;
  overdueCount: number;
  lowStockCount: number;
  dailyChart: DailyChartPoint[];
}

export const analyticsService = {
  async getDashboardSummary(): Promise<DashboardSummary> {
    const [customers, lowStock, sales, transactions] = await Promise.all([
      customerService.list(),
      inventoryService.getLowStockProducts(),
      salesService.listRecent(500),
      ledgerService.listAllActive(),
    ]);

    // shortcut: scans recent 500 sales and active transactions in memory; index by createdAt past ~10k rows
    const today = todayKey();
    let todaySalesUZS = 0;
    let todayProfitUZS = 0;
    let todaySalesUSD = 0;
    let todayProfitUSD = 0;

    for (const s of sales) {
      if (s.status !== 'completed') continue;
      if (localDateKey(s.createdAt) !== today) continue;
      if (s.currency === 'UZS') {
        todaySalesUZS += s.totalAmount;
        todayProfitUZS += s.grossProfit;
      } else {
        todaySalesUSD += s.totalAmount;
        todayProfitUSD += s.grossProfit;
      }
    }

    const custBalances = await ledgerService.getAllBalancesMap('customer');
    const suppBalances = await ledgerService.getAllBalancesMap('supplier');

    let customerDebtUZS = 0;
    let customerDebtUSD = 0;
    let overdueCount = 0;

    for (const c of customers) {
      const b = custBalances.get(c.id);
      if (!b) continue;
      if (b.UZS > 0) customerDebtUZS += b.UZS;
      if (b.USD > 0) customerDebtUSD += b.USD;
      if (b.overdueCount > 0) overdueCount += 1;
    }

    let supplierDebtUZS = 0;
    let supplierDebtUSD = 0;
    let supplierAdvanceUZS = 0;
    let supplierAdvanceUSD = 0;
    for (const b of suppBalances.values()) {
      if (b.UZS > 0) supplierDebtUZS += b.UZS;
      else if (b.UZS < 0) supplierAdvanceUZS += Math.abs(b.UZS);
      if (b.USD > 0) supplierDebtUSD += b.USD;
      else if (b.USD < 0) supplierAdvanceUSD += Math.abs(b.USD);
    }

    const days: DailyChartPoint[] = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const dateStr = localDateKey(d);
      days.push({
        date: dateStr,
        label: dateStr.slice(5),
        salesUZS: 0,
        profitUZS: 0,
        debtUZS: 0,
        paidUZS: 0,
      });
    }
    const dayMap = new Map(days.map((d) => [d.date, d]));

    for (const s of sales) {
      if (s.status !== 'completed' || s.currency !== 'UZS') continue;
      const point = dayMap.get(localDateKey(s.createdAt));
      if (point) {
        point.salesUZS += s.totalAmount;
        point.profitUZS += s.grossProfit;
      }
    }

    for (const tx of transactions) {
      if (tx.entityType !== 'customer' || tx.currency !== 'UZS') continue;
      const point = dayMap.get(localDateKey(tx.createdAt));
      if (!point) continue;
      if (tx.type === 'debt') point.debtUZS += tx.amount;
      if (tx.type === 'payment') point.paidUZS += tx.amount;
    }

    return {
      todaySalesUZS,
      todayProfitUZS,
      todaySalesUSD,
      todayProfitUSD,
      customerDebtUZS,
      customerDebtUSD,
      supplierDebtUZS,
      supplierDebtUSD,
      supplierAdvanceUZS,
      supplierAdvanceUSD,
      netBalanceUZS: customerDebtUZS + supplierAdvanceUZS - supplierDebtUZS,
      netBalanceUSD: customerDebtUSD + supplierAdvanceUSD - supplierDebtUSD,
      overdueCount,
      lowStockCount: lowStock.length,
      dailyChart: days,
    };
  },
};
