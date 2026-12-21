'use client';

import { useState } from 'react';

/** The first settled request unlocks the page; subsequent filter refreshes
 * keep the existing controls mounted and use their local loading feedback. */
export function useInitialPageLoading(loading: boolean) {
  const [settled, setSettled] = useState(!loading);
  if (!loading && !settled) setSettled(true);
  return loading && !settled;
}

/** Shared visual for route navigation and the destination's initial data fetch. */
export function PageLoadError({ message = 'Could not load page data. Please try again.' }: { message?: string }) {
  return (
    <div className="erp-page-loader" role="alert">
      <p>{message}</p>
      <button type="button" className="erp-page-load-retry" onClick={() => window.location.reload()}>Retry</button>
    </div>
  );
}

export default function PageLoader({ navigation = false }: { navigation?: boolean }) {
  return (
    <div className={navigation ? 'erp-page-loader erp-navigation-loader' : 'erp-page-loader'} role="status" aria-live="polite" aria-label="Loading page" data-testid="erp-page-loader">
      <span className="erp-page-loader-spinner" aria-hidden="true" />
      <span>Loading page…</span>
    </div>
  );
}
