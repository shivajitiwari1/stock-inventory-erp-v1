# Module Test Results

| Module / workflow | Method | Result |
|---|---|---|
| Module disable -> access denied -> re-enable | Platform override API + tenant API | PASS (200 -> disable 200 -> tenant 403 -> inherit 200 -> tenant 200) |
| Core module override refused | Platform override API on inventory | PASS (403, core modules are protected) |
| Module with dependents refused | Platform override API on suppliers | PASS (409, disable dependents first) |
| Material issue creation | Browser form (Chrome, recorded) | PASS (HTTP 201, MI-20261219-ISNI) |
| Inventory Excel export | Browser download (recorded) | PASS (inventory-2026-12-19.xlsx, 19,183 bytes) |
| PO maker-checker approval | Second user after first-login password change | PASS (submitted -> approved -> issued) |
| Enterprise plan assignment | Platform API | PASS (ENTERPRISE, complimentary, monthly) |
| Multi-company isolation | Second company fixture | PASS (8 checks, fixture deleted) |
| OCR extraction | Local tesseract worker | PASS (10/10, 88.5% avg confidence) |
| DMR import and dashboard | Import script + Chrome | PASS (1,889 lines, dashboard totals correct) |

| Stock transfer via UI form | Browser form (Chrome) | NOT COMPLETED - the form opened but the scripted submit fired no request; API-created transfers are verified |
| ESLint (changed scope) | npx eslint | PASS - 0 problems |
| TypeScript | npx tsc --noEmit | PASS |
| Production build | npm run build | PASS |
