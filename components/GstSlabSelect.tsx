'use client';

import { useEffect, useMemo, useState } from 'react';
import { gstSplit, isRateApplicable, resolveGstSlabSelection, type TaxRateConfig } from '@/lib/gst';

/**
 * Single GST slab dropdown with read-only tax breakup.
 * - One slab selection drives the rate; CGST+SGST(/UTGST) OR IGST is shown, never both.
 * - Taxable/Nil/Exempt/Non-GST/Reverse-charge categories come from the configured slab.
 * - Historical slabs stay selectable only inside their effective dates.
 */
export default function GstSlabSelect({
  value,
  onChange,
  taxableAmount,
  isUnionTerritory = false,
  defaultSupplyType = 'INTRA',
  className = '',
  label = 'GST %',
  compact = false,
  fieldClassName,
}: {
  /** Selected slab id (or legacy percent string). */
  value: string;
  onChange: (ratePercent: string, rate: TaxRateConfig | null) => void;
  taxableAmount?: string | number;
  isUnionTerritory?: boolean;
  defaultSupplyType?: 'INTRA' | 'INTER';
  className?: string;
  label?: string;
  /** Slab choice only, for dense line rows that show their own tax total. */
  compact?: boolean;
  fieldClassName?: string;
}) {
  const [rates, setRates] = useState<TaxRateConfig[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [supplyType, setSupplyType] = useState<'INTRA' | 'INTER'>(defaultSupplyType);
  const [selectedId, setSelectedId] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetch('/api/tax-rates')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: TaxRateConfig[]) => { if (mounted) setRates(Array.isArray(data) ? data : []); })
      .catch(() => { if (mounted) setLoadFailed(true); })
      .finally(() => { if (mounted) setLoaded(true); });
    return () => { mounted = false; };
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const applicable = useMemo(() => rates.filter((r) => isRateApplicable(r, today)), [rates, today]);
  // Sync the dropdown with a stored slab id / legacy rate percent (edit forms).
  useEffect(() => {
    if (!loaded) return;
    setSelectedId((prev) => resolveGstSlabSelection(applicable, value, prev));
  }, [loaded, value, applicable]);
  const selected = applicable.find((r) => String(r.id) === selectedId) ?? null;

  const split = useMemo(() => {
    if (!selected) return null;
    try {
      return gstSplit({
        taxableAmount: taxableAmount ?? '0',
        rate: selected,
        intraState: supplyType === 'INTRA',
        isUnionTerritory,
      });
    } catch {
      return null;
    }
  }, [selected, taxableAmount, supplyType, isUnionTerritory]);

  const pick = (id: string) => {
    setSelectedId(id);
    const rate = applicable.find((r) => String(r.id) === id) ?? null;
    onChange(rate ? String(rate.ratePercent ?? '0') : '', rate);
  };

  const inputCls = fieldClassName ?? 'w-full px-2 py-1.5 border border-gray-300 dark:border-slate-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100';

  return (
    <div className={`space-y-1 ${className}`}>
      {loaded && (loadFailed || !rates.length) ? (
        // No configured slabs: keep the legacy manual percent entry usable.
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value, null)}
          className={inputCls}
          placeholder="Tax %"
          aria-label={label}
        />
      ) : (
        <select value={selectedId} onChange={(e) => pick(e.target.value)} className={inputCls} aria-label={label} disabled={!loaded}>
          <option value="">{!loaded ? 'Loading GST slabs…' : 'Select GST slab'}</option>
          {applicable.map((r) => (
            <option key={String(r.id)} value={String(r.id)}>
              {r.name || r.code} ({Number(r.ratePercent)}%){r.taxCategory && r.taxCategory !== 'TAXABLE' ? ` · ${String(r.taxCategory).replaceAll('_', ' ')}` : ''}
            </option>
          ))}
        </select>
      )}

      {!compact && selected && (
        <select value={supplyType} onChange={(e) => setSupplyType(e.target.value as 'INTRA' | 'INTER')} className={inputCls} aria-label="Supply type">
          <option value="INTRA">Intra-state (CGST + {isUnionTerritory ? 'UTGST' : 'SGST'})</option>
          <option value="INTER">Inter-state (IGST)</option>
        </select>
      )}

      {!compact && split && (
        <div className="grid grid-cols-2 gap-1 text-xs text-gray-600 dark:text-slate-400" data-testid="gst-breakup">
          {split.supplyType === 'INTRA' ? (
            <>
              <span>CGST: {taxableAmount !== undefined ? `₹${split.cgstAmount}` : `${Number(split.ratePercent) / 2}%`}</span>
              {isUnionTerritory
                ? <span>UTGST: {taxableAmount !== undefined ? `₹${split.utgstAmount}` : `${Number(split.ratePercent) / 2}%`}</span>
                : <span>SGST: {taxableAmount !== undefined ? `₹${split.sgstAmount}` : `${Number(split.ratePercent) / 2}%`}</span>}
            </>
          ) : (
            <span className="col-span-2">IGST: {taxableAmount !== undefined ? `₹${split.igstAmount}` : `${split.ratePercent}%`}</span>
          )}
          {taxableAmount !== undefined && <span className="col-span-2 font-medium text-gray-700 dark:text-slate-300">Total GST: ₹{split.totalTax}</span>}
          {split.note && <span className="col-span-2">{split.note}</span>}
        </div>
      )}
    </div>
  );
}
