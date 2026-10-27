import { describe, expect, it } from 'bun:test';
import { CashFlowService } from '../services/cash-flow.service';
import { FinanceVerificationService } from '../services/finance-verification.service';
import { PaymentGatewayService } from '../services/payment-gateway.service';

describe('PaymentGateway & CashFlow Service Unit Tests', () => {
  it('should generate valid formatted order IDs', () => {
    const uktOrderId = PaymentGatewayService.generateOrderId('ukt');
    const pmbOrderId = PaymentGatewayService.generateOrderId('pmb_pendaftaran');

    expect(uktOrderId.startsWith('UKT-')).toBe(true);
    expect(pmbOrderId.startsWith('PMB-')).toBe(true);
    expect(uktOrderId.length).toBeGreaterThan(15);
  });

  it('should handle cash flow summary calculation defaults without error', async () => {
    const summary = await CashFlowService.getSummary({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });

    expect(summary).toBeDefined();
    expect(typeof summary.totalInflow).toBe('number');
    expect(typeof summary.totalOutflow).toBe('number');
    expect(typeof summary.netCashFlow).toBe('number');
    expect(Array.isArray(summary.breakdownKategori)).toBe(true);
    expect(Array.isArray(summary.breakdownMetode)).toBe(true);
  });

  it('should handle verification queue retrieval without crashing', async () => {
    const queue = await FinanceVerificationService.getQueue({
      page: 1,
      limit: 10,
      status: 'all',
    });

    expect(queue).toBeDefined();
    expect(Array.isArray(queue.data)).toBe(true);
    expect(queue.meta).toBeDefined();
    expect(typeof queue.meta.total).toBe('number');
  });

  it('should reject simulateSuccess in production environment', async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(PaymentGatewayService.simulateSuccess('UKT-TEST-123')).rejects.toThrow(
        'Simulasi pembayaran dinonaktifkan pada lingkungan produksi',
      );
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});
