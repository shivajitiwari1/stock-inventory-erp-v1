
export function stockIssueNetOut(status: string, qty: number, returnedQty: number): number {
  if (status === 'Fully Returned') return 0;
  if (status === 'Partially Returned') return Math.max(0, qty - returnedQty);
  return qty;
}
