/**
 * Shared quotation arithmetic for the draft UI and persistence.
 * Preserve the existing server policy: round the taxable amount first,
 * round each GST-inclusive line total, then round accumulated totals.
 */
export const roundQuotationMoney = (n: number): number =>
  Math.round((n + Number.EPSILON) * 100) / 100;

export function quotationLineTotals(quantity: number, rate: number, taxPercent: number | null = null) {
  const subtotal = roundQuotationMoney(quantity * rate);
  const total = roundQuotationMoney(subtotal * (1 + (taxPercent ?? 0) / 100));
  return { subtotal, gst: roundQuotationMoney(total - subtotal), total };
}

export function sumQuotationTotals(lines: ReadonlyArray<ReturnType<typeof quotationLineTotals>>) {
  return lines.reduce((sum, line) => ({
    subtotal: roundQuotationMoney(sum.subtotal + line.subtotal),
    gst: roundQuotationMoney(sum.gst + line.gst),
    total: roundQuotationMoney(sum.total + line.total),
  }), { subtotal: 0, gst: 0, total: 0 });
}
