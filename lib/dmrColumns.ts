/**
 * Canonical DMR workbook columns, shared by the import UI and the import API.
 * Header text is matched case/space/punctuation-insensitively (see normHeader).
 */
export interface DmrColumnDef {
  field: string;
  header: string;
  label: string;
  numeric?: boolean;
  required?: boolean;
}

export const DMR_COLUMNS: DmrColumnDef[] = [
  { field: 'legacyMrnNo', header: 'MRN NO', label: 'MRN No', required: true },
  { field: 'receiptDateRaw', header: 'DATE', label: 'Receipt date', required: true },
  { field: 'vehicleRaw', header: 'VEHICLE NO', label: 'Vehicle' },
  { field: 'gateEntryNo', header: 'GATE ENTRY NO', label: 'Gate entry' },
  { field: 'challanNo', header: 'CHALLAN NO', label: 'Challan' },
  { field: 'billNo', header: 'BILL NO', label: 'Bill No' },
  { field: 'vendorRaw', header: 'NAME OF THE VENDORS', label: 'Supplier', required: true },
  { field: 'descriptionRaw', header: 'MATERIALS DESCRIPTION', label: 'Material description' },
  { field: 'billingName', header: 'BILLING NAME', label: 'Billing name' },
  { field: 'materialName', header: 'MATERIALS NAME', label: 'Material name' },
  { field: 'measurement', header: 'MEASUREMENT', label: 'Measurement' },
  { field: 'unitRaw', header: 'UNIT', label: 'Unit', required: true },
  { field: 'qty', header: 'QTY', label: 'Quantity', numeric: true, required: true },
  { field: 'rate', header: 'RATE', label: 'Rate', numeric: true, required: true },
  { field: 'amount', header: 'T.AMOUNT', label: 'Line amount', numeric: true, required: true },
  { field: 'taxPercent', header: '%', label: 'Tax component %', numeric: true },
  { field: 'gstAmount', header: 'GST %', label: 'GST amount', numeric: true },
  { field: 'cgstAmount', header: 'CGST', label: 'CGST', numeric: true },
  { field: 'freightAmount', header: 'FRIGHT CHARGE', label: 'Freight', numeric: true },
  { field: 'billAmount', header: 'BILL AMOUNTS', label: 'Bill amount', numeric: true },
  { field: 'extraRaw', header: 'COLUMN1', label: 'Extra column' },
  { field: 'remarkRaw', header: 'REMARK', label: 'Remark' },
];

/** Uppercase and keep only A-Z 0-9 % so "T.Amount", "T AMOUNT" and "t.amount" all match. */
export const normHeader = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9%]/g, '');
