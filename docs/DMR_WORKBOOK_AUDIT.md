# DMR Workbook Audit, Mapping and Reconciliation

Source (private, read-only): `docs/private/DMR FROM 1st APRIL 2026.xlsx` · SHA-256 `c7782724b14d68090fa4062480792910f8576402e96c1b92737832b26feb0eff`

Import mode used: **HISTORICAL_REGISTER_ONLY** - no stock, valuation or payable mutations (verified: products/inventory/stock_movements counts remain 0 after import).

## Verified workbook facts (our parse vs specification)

| Metric | Specification | Our parse | Match |
|---|---|---|---|
| Sheets | 3 (Sheet1 data; Sheet2/3 empty) | 3 | ✅ |
| Material lines | 1,889 | 1,889 | ✅ |
| Distinct MRNs | 988 | 988 | ✅ |
| Multi-line MRNs / max lines | 208 / 30 | 208 / 30 | ✅ |
| Missing qty / unit / rate / vendor / date / gate / bill no | 34/33/324/7/4/1086/315 | 34/33/324/7/4/1086/315 | ✅ |
| Bill Amount sum | ₹98,406,083.94 | ₹98,406,083.94 | ✅ |
| Qty×Rate vs T.Amount (₹0.05) | 25 of 1,560 differ | 25 of 1,560 differ | ✅ |
| Bill reconciliation | 41 differ; 29 match without freight; 12 neither | 41 differ; 29 match without freight; 12 neither | ✅ |
| Distinct vendors (trimmed) | 118 | 118 | ✅ |
| Distinct materials (trimmed) | 1,115 | 1,115 | ✅ |
| Distinct units | 30 | 30 | ✅ |

## Differences requiring review (not silently changed)

- **Bill reconciliation denominator**: spec quotes 1,883 comparable rows; our strict comparison (both T.Amount and Bill present) uses 1,560. The mismatch count and its 29/12 split match exactly, so the difference is denominator definition (rows with a missing T.Amount), not row content.
- **Zero bill totals**: spec reports 327; our parse finds 2 blank and 0 numeric zeros in the BILL AMOUNTS column. Definition to be agreed with the business before any conclusion.
- **Duplicate candidates**: our normalized-content fingerprint flags 14 rows beyond the first occurrence (e.g. 11/12/13/14/16, 24/25, 30/31/35/37, 809-817, 1210 after 1207, 1389 after 1387). The specification's single exact duplicate (1207/1210) is included. Candidates are flagged for review, never discarded.
- **Dates**: 4 blank dates and one unresolved short-year date (`11.10.26`, row 1367 retained raw) require human approval - no century guessing.
- **MRN anomalies**: 6585 spans multiple vehicles/challans/bills; 6551 multiple gate numbers; 7446 vendor-field anomaly - rows are preserved individually and never collapsed.

## Column mapping (as implemented)

MRN NO→legacyMrnNo · DATE→receiptDateRaw/parsed · VEHICLE NO→vehicleRaw · GATE ENTRY NO→gateEntryNo · CHALLAN NO→challanNo · BILL NO→billNo · NAME OF THE VENDORS→vendorRaw · MATERIALS DESCRIPTION→descriptionRaw · BILLING NAME→billingName · MATERIALS NAME→materialName · MEASUREMENT→measurement · UNIT→unitRaw · QTY→qty · RATE→rate · T.AMOUNT→amount · %→taxPercent · GST %→gstAmount (amount despite header) · CGST→cgstAmount · FRIGHT CHARGE→freightAmount · BILL AMOUNTS→billAmount · Column1→extraRaw · REMARK→remarkRaw.

Headers are matched by normalized text (no column shifting); formula cells use cached values only - formulas/macros are never executed.

## Staging result

- 1 batch (`dmr_import_batches`, VALIDATED, HISTORICAL_REGISTER_ONLY)
- 1,889 staged lines (`dmr_import_rows`) with full raw JSON preserved
- 2,232 exceptions (`dmr_import_exceptions`): 549 ERROR rows, 50 WARNING rows, 1,290 VALID
- Re-importing the same file is refused (unique company+hash); nothing is duplicated.

## How to import

```powershell
node scripts/dmr-import.mjs --dry-run   # summary only
node scripts/dmr-import.mjs             # stage into local MySQL
```

## Outstanding business decisions

Approve supplier/product/UOM aliases, the zero-bill and duplicate definitions, the short-year date, and whether any future OPENING_STOCK_CUTOVER is authorized (never derive current stock from receipt-only history).
