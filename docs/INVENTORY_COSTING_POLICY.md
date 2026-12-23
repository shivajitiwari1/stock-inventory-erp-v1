# Inventory Costing Policy

**Project:** Medhavya Stock Inventory ERP SaaS  
**Date:** 2026-12-23  
**Status:** Policy documented; implementation is a feature gap (FG-002)

---

## Recommended Costing Policy: Weighted Average Cost (WAC)

The Weighted Average Cost method is recommended as the standard inventory costing policy for this ERP. Under WAC, each inventory item's unit cost is recalculated after every purchase receipt by computing the weighted average of the existing inventory cost and the newly received cost.

### Costing Formula

```
New Average Cost = (Existing Quantity × Existing Average Cost + Received Quantity × Purchase Cost) / (Existing Quantity + Received Quantity)
```

### Costing Events

| Event | Cost Impact | Cost Source |
|-------|------------|-------------|
| Opening stock | Initial valuation | Opening stock entry with unit cost |
| Purchase receipt (GRN/MRN) | Updates weighted average | PO rate at time of receipt |
| Material issue (MIS) | Issues at current average cost | Current inventory average cost |
| Material return | Returns at issue cost | Original issue cost (FIFO layer tracking recommended) |
| Purchase return | Removes at current average cost | Current inventory average cost |
| Stock transfer | Moves at average cost | Source warehouse average cost |
| Stock adjustment | Revalues at adjustment cost | Adjustment entry unit cost |
| Damaged/scrapped | Removes at average cost | Current inventory average cost |

### Requirements

1. **Cost layer tracking:** Maintain a cost layer table (`inventory_cost_layers`) with `productId`, `warehouseId`, `quantity`, `unitCost`, `layerDate`, `sourceType`, `sourceId`.
2. **Historical snapshots:** Never silently revalue previously posted transactions. Each posting records the unit cost at time of posting in `stock_ledger.unitCost`.
3. **Warehouse-level costing:** Costs are tracked per product per warehouse (not global).
4. **Project-level costing:** Where projectId is available on transactions, cost attribution flows to the project.
5. **UOM conversion:** Costs must be normalized to the base UOM before averaging.

### Database Schema Requirements (Not Yet Implemented)

```sql
CREATE TABLE inventory_cost_layers (
  id VARCHAR(64) PRIMARY KEY,
  companyId VARCHAR(64) NOT NULL,
  productId VARCHAR(64) NOT NULL,
  warehouseId VARCHAR(64) NOT NULL,
  layerQuantity DECIMAL(18,4) NOT NULL,
  layerCost DECIMAL(18,4) NOT NULL,
  averageCost DECIMAL(18,4) NOT NULL,
  sourceType VARCHAR(30) NOT NULL,
  sourceId VARCHAR(64) NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE inventory_valuation_snapshots (
  id VARCHAR(64) PRIMARY KEY,
  companyId VARCHAR(64) NOT NULL,
  productId VARCHAR(64) NOT NULL,
  warehouseId VARCHAR(64) NOT NULL,
  quantity DECIMAL(18,4) NOT NULL,
  averageCost DECIMAL(18,4) NOT NULL,
  totalValue DECIMAL(18,4) NOT NULL,
  snapshotDate DATE NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### Current State

- The `stock_ledger` table has a `unitCost` column but it is not consistently populated by `postStockEvent()`.
- The `inventory` table tracks quantities only (no cost information).
- No cost layer or valuation snapshot tables exist.
- Weighted average costing engine is not implemented.

### Implementation Priority

This is classified as **Feature Gap FG-002** and requires:
1. New database migrations for cost layers and valuation snapshots
2. Updates to `services/stockService.ts` to track and recalculate weighted average costs
3. New API endpoints for inventory valuation reports
4. Frontend components for stock valuation and ageing reports
