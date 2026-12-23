/** Derives capacity metrics for a warehouse row. Usage always comes from physical stock. */
export function withCapacity<T extends Record<string, unknown>>(row: T, usage: number) {
  const mode = String(row.capacityMode ?? 'QUANTITY');
  const capacity = Number(row.capacity ?? 0);
  const configured = capacity > 0 && mode === 'QUANTITY';
  const utilization = configured ? Math.round((usage / capacity) * 1000) / 10 : null;
  return {
    ...row,
    computedUsage: usage,
    remainingCapacity: configured ? Math.max(capacity - usage, 0) : null,
    utilizationPercent: utilization,
    capacityConfigured: configured,
    capacityNote: configured ? null : capacity > 0 ? `Usage for ${mode} capacity is not configured` : 'Capacity not configured',
    capacityWarning: configured && usage >= capacity * (Number(row.warningThreshold ?? 80) / 100),
    capacityFull: configured && usage >= capacity,
  };
}
