const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function orderWithGstSlabsAndCoupon() {
  return {
    id: 2001,
    date: '29/11/2026',
    customer: 'Characterization Customer',
    paymentMode: 'cash',
    status: 'completed',
    items: [
      {
        id: 1,
        sku: 'GRN-001',
        name: 'Rice',
        hsn: '1006',
        price: 640,
        qty: 1
      },
      {
        id: 8,
        sku: 'BEV-001',
        name: 'Tea',
        hsn: '0902',
        price: 140,
        qty: 1
      }
    ],
    coupon: 'SAVE10'
  };
}

test('CURRENT BEHAVIOUR: pricing applies the HSN GST slabs after proportional coupon discount', () => {
  const order = orderWithGstSlabsAndCoupon();
  const totals = pricing.computeTotals(order.items, order.coupon);

  assert.equal(totals.subtotal, 780);
  assert.equal(totals.discount, 78);
  assert.equal(totals.tax, 51.48);
  assert.equal(totals.cgst, 25.74);
  assert.equal(totals.sgst, 25.74);
  assert.equal(totals.total, 753.48);
  assert.deepEqual(
    totals.lines.map((line) => ({ gstPercent: line.gstPercent, taxable: line.taxable, tax: line.tax })),
    [
      { gstPercent: 5, taxable: 576, tax: 28.8 },
      { gstPercent: 18, taxable: 126, tax: 22.68 }
    ]
  );
});

test('FIXED BEHAVIOUR: printable invoice matches the customer ledger GST breakdown and total', () => {
  const order = orderWithGstSlabsAndCoupon();
  const ledgerTotals = pricing.computeTotals(order.items, order.coupon);
  const invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(invoiceFigures.subtotal, ledgerTotals.subtotal);
  assert.equal(invoiceFigures.discount, ledgerTotals.discount);
  assert.equal(invoiceFigures.tax, ledgerTotals.tax);
  assert.equal(invoiceFigures.cgst, ledgerTotals.cgst);
  assert.equal(invoiceFigures.sgst, ledgerTotals.sgst);
  assert.equal(invoiceFigures.total, ledgerTotals.total);
  assert.deepEqual(
    invoiceFigures.rows.map((row) => ({ gstPercent: row.gstPercent, lineTax: row.lineTax })),
    ledgerTotals.lines.map((line) => ({ gstPercent: line.gstPercent, lineTax: line.tax }))
  );
});

test('CURRENT BEHAVIOUR: printable invoice uses HSN GST and discounts before tax', () => {
  const order = orderWithGstSlabsAndCoupon();
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, 780);
  assert.equal(figures.discount, 78);
  assert.equal(figures.tax, 51.48);
  assert.equal(figures.cgst, 25.74);
  assert.equal(figures.sgst, 25.74);
  assert.equal(figures.total, 753.48);
  assert.deepEqual(
    figures.rows.map((row) => ({ gstPercent: row.gstPercent, lineTax: row.lineTax })),
    [
      { gstPercent: 5, lineTax: 28.8 },
      { gstPercent: 18, lineTax: 22.68 }
    ]
  );
});

test('CURRENT BEHAVIOUR: GST reconciliation reports the invoice and stored ledger total as matched', () => {
  const sourceOrder = orderWithGstSlabsAndCoupon();
  const ledgerTotals = pricing.computeTotals(sourceOrder.items, sourceOrder.coupon);
  const db = {
    orders: [{
      ...sourceOrder,
      subtotal: ledgerTotals.subtotal,
      discount: ledgerTotals.discount,
      tax: ledgerTotals.tax,
      total: ledgerTotals.total
    }]
  };

  const reconciliation = reports.getGstReconciliation(db);

  assert.equal(reconciliation.totalChecked, 1);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.rows[0].matched, true);
  assert.equal(reconciliation.rows[0].ledgerTax, 51.48);
  assert.equal(reconciliation.rows[0].invoiceTax, 51.48);
  assert.equal(reconciliation.rows[0].ledgerTotal, 753.48);
  assert.equal(reconciliation.rows[0].invoiceTotal, 753.48);
  assert.equal(reconciliation.rows[0].delta, 0);
});
