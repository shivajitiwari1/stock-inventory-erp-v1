# UOM Conversion Guide

**Project:** Medhavya Stock Inventory ERP SaaS  
**Date:** 2026-12-23  
**Status:** Feature gap (FG-001); design documented; implementation pending

---

## Overview

Unit of Measure (UOM) conversion allows products to be transacted in different units while maintaining a single base UOM for inventory tracking. Examples: 1 Box = 100 Pieces, 1 Metric Ton = 1000 Kilograms.

---

## Design

### Base UOM per Product

Each product has exactly one base UOM (e.g., `PCS`, `KG`, `MTR`). All inventory balances are stored and tracked in the base UOM.

### UOM Conversion Table

| Field | Type | Description |
|-------|------|-------------|
| id | VARCHAR(64) | Primary key |
| companyId | VARCHAR(64) | Company scope |
| productId | VARCHAR(64) | Product scope |
| fromUOM | VARCHAR(20) | Source unit |
| toUOM | VARCHAR(20) | Target unit |
| conversionFactor | DECIMAL(18,6) | Multiplier to convert fromUOM → toUOM |
| isBase | BOOLEAN | Whether toUOM is the product's base UOM |
| createdAt | TIMESTAMP | Creation timestamp |

### Conversion Rules

1. **Base UOM anchor:** Every product must have exactly one conversion row where `toUOM = baseUOM` with `conversionFactor = 1`.
2. **Conversion direction:** `quantityInBaseUOM = quantityInTransactionUOM × conversionFactor`.
3. **Inverse conversion:** `quantityInTransactionUOM = quantityInBaseUOM / conversionFactor`.
4. **Precision:** Conversion factors stored with up to 6 decimal places; resulting quantities rounded to 4 decimal places.
5. **Incompatible units:** Conversions between different dimensions (e.g., `PCS` → `KG`) are rejected unless explicitly defined for that product.

### Transaction Flow

| Transaction Type | UOM Capture | Base UOM Normalization |
|-----------------|-------------|----------------------|
| Purchase Order | Ordered UOM + rate | Convert orderedQty → base UOM for stock tracking |
| GRN/MRN Receipt | Received UOM | Convert receivedQty → base UOM for inventory |
| Material Issue | Issue UOM | Convert issueQty → base UOM for inventory deduction |
| Stock Transfer | Transfer UOM | Convert transferQty → base UOM |
| Stock Adjustment | Adjustment UOM | Convert adjustmentQty → base UOM |

### Database Schema Requirements (Not Yet Implemented)

```sql
CREATE TABLE uom_conversions (
  id VARCHAR(64) PRIMARY KEY,
  companyId VARCHAR(64) NOT NULL,
  productId VARCHAR(64) NOT NULL,
  fromUOM VARCHAR(20) NOT NULL,
  toUOM VARCHAR(20) NOT NULL,
  conversionFactor DECIMAL(18,6) NOT NULL,
  isBase BOOLEAN DEFAULT 0 NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_uom_conv (companyId, productId, fromUOM, toUOM)
);

ALTER TABLE purchase_order_items ADD COLUMN transactionUOM VARCHAR(20);
ALTER TABLE purchase_order_items ADD COLUMN conversionFactor DECIMAL(18,6);
ALTER TABLE grn_items ADD COLUMN transactionUOM VARCHAR(20);
ALTER TABLE grn_items ADD COLUMN conversionFactor DECIMAL(18,6);
ALTER TABLE stock_issues ADD COLUMN transactionUOM VARCHAR(20);
ALTER TABLE stock_issues ADD COLUMN conversionFactor DECIMAL(18,6);
```

### Current State

- The `products` table has a `unitType` field (default `PCS`) but no conversion factors.
- All transaction tables (`purchase_order_items`, `grn_items`, `mrn_items`, `stock_issues`, etc.) store quantity in a single unit with no conversion tracking.
- The `stockService.postStockEvent()` operates on quantities without UOM awareness.
- No UOM conversion API or UI exists.

### Implementation Priority

This is classified as **Feature Gap FG-001** and requires:
1. New `uom_conversions` table and migration
2. `transactionUOM` and `conversionFactor` columns on all transaction line-item tables
3. UOM conversion logic in `services/stockService.ts`
4. Frontend UOM selectors on all transaction forms
5. Backward compatibility: existing transactions without UOM data default to `PCS` with factor 1

### Example

Product: "Cement" with base UOM = `KG`
- UOM conversion: 1 `BAG` = 50 `KG` (conversionFactor = 50)
- PO ordered: 10 `BAG` at ₹400/BAG
- Normalized: 500 `KG` at ₹80/KG
- GRN received: 10 `BAG` → 500 `KG` posted to inventory
- Material issue: 2 `BAG` → 100 `KG` deducted from inventory
