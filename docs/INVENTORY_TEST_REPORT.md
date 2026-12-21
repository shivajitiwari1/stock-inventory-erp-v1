# Inventory Test Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PASS for the mandatory scenario

## Mandatory scenario (executed)

Test material created with opening stock 5 in the Acme tenant, then:

| Step | Expected | Actual | Status |
|---|---|---|---|
| Issue 2 units | available 3 | 3 | PASS |
| Return 1 usable | available 4, status Partially Returned, returnedQty 1 | 4, Partially Returned, 1 | PASS |
| Return 1 damaged | status Fully Returned, returnedQty 2 | Fully Returned, 2 | PASS |
| Final buckets | available 4, damaged 1, total 5 | 4 / 1 / 5 | PASS |
| Inventory vs ledger | equal per bucket | equal | PASS |
| Over-return | 409 | 409 | PASS |
| Issue beyond stock | 409 | 409 | PASS |
| Issue without contractor | 400 (was 500) | 400 | PASS |

Result: **21 passed, 0 failed**. Synthetic rows removed afterwards.

## Earlier verified

- stockService totalQuantity recompute (bucket invariant) + tenant reconciliation.
- Stock valuation consistent with inventory after reconciliation.
