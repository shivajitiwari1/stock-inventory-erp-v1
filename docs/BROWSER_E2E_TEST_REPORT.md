# Browser E2E Test Report

Tool: Playwright driving installed Google Chrome against http://127.0.0.1:3000.

## Company workspace smoke test
- Routes sourced from the actual tenant menu: 67
- Clean: 66
- Issues: 1
- /material-return: console error "Failed to fetch" during rapid navigation. Retested in isolation twice: no console errors, no failed requests. Transient, not reproducible.

## Public website test
- Pages: 16
- Clean: 15
- Issues: 1
- /support: 401 from /api/support/tickets while signed out - expected behavior, documented in the existing test suite.

## What this proves and what it does not
This proves every module page opens, renders and issues no failing API calls for an entitled company admin, and the public site is navigable. It does not prove CRUD, approvals, stock posting, OCR, DMR commit from the browser or cross-company isolation - those remain outstanding.
