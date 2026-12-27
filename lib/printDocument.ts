let activeCleanup: (() => void) | undefined;

/**
 * Print a complete, application-generated HTML document in the current tab.
 * Call only from a deliberate Print button handler, never an effect.
 * The caller must escape all record values inserted into its HTML template.
 */
export function printHtmlDocument(html: string): void {
  // Recover from browsers that do not dispatch afterprint on cancellation.
  activeCleanup?.();
  const iframe = document.createElement('iframe');
  iframe.title = 'Printable document';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.tabIndex = -1;
  // A rendered 1px frame avoids display:none printing inconsistencies.
  Object.assign(iframe.style, {
    position: 'fixed', bottom: '0', right: '0', width: '1px', height: '1px',
    border: '0', opacity: '0', pointerEvents: 'none',
  });
  document.body.appendChild(iframe);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let printWindow: Window | null = null;
  const cleanup = () => {
    if (timer !== undefined) clearTimeout(timer);
    printWindow?.removeEventListener('afterprint', cleanup);
    iframe.remove();
    if (activeCleanup === cleanup) activeCleanup = undefined;
  };
  activeCleanup = cleanup;
  try {
    printWindow = iframe.contentWindow;
    const printDocument = iframe.contentDocument;
    if (!printWindow || !printDocument) throw new Error('Print frame unavailable');
    printDocument.open();
    printDocument.write(html);
    printDocument.close();
    printWindow.addEventListener('afterprint', cleanup, { once: true });
    // Fallback for engines that omit afterprint; the next explicit request
    // also clears the old frame, so no prior document is printed.
    timer = setTimeout(cleanup, 10 * 60 * 1000);
    printWindow.focus();
    printWindow.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
