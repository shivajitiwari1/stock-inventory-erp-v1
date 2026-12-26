'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * PrintWrapper - Reusable print iframe component.
 *
 * Creates a hidden iframe with @media print CSS for print preview.
 * DOES NOT auto-invoke window.print() - caller must explicitly print.
 *
 * @param title Document title for the print preview (set via CSS @page)
 * @param printContent HTML content to display in print (should include @media print styles)
 * @returns Object with iframeRef and print() function
 */
export function PrintWrapper({ title, printContent }: { title: string; printContent: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    // Only write content to iframe when explicitly set by caller
    // DOES NOT automatically trigger printing
    if (iframeRef.current) {
      const iframe = iframeRef.current;
      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      if (iframeDoc) {
        iframeDoc.open();
        iframeDoc.write(`
          <!DOCTYPE html>
          <html lang="en">
          <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <title>${title}</title>
            <style>
              @page {
                size: A4;
                margin: 20mm 15mm 20mm 15mm;
              }
              body {
                font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
                font-size: 10px;
                line-height: 1.2;
                color: #111;
                background: white;
                margin: 0;
                padding: 0;
              }
              .container {
                max-width: 100%;
                padding: 0;
              }
              h1, h2, h3 {
                font-size: 14px;
                font-weight: bold;
                margin: 4px 0;
                color: #111;
              }
              .grid {
                display: grid;
                gap: 4px;
              }
              .grid-2 {
                grid-template-columns: 1fr 1fr;
              }
              .grid-3 {
                grid-template-columns: 1fr 1fr 1fr;
              }
              .grid-4 {
                grid-template-columns: 1fr 1fr 1fr 1fr;
              }
              table {
                width: 100%;
                border-collapse: collapse;
                margin: 4px 0;
                font-size: 10px;
              }
              th, td {
                border: 1px solid #999;
                padding: 3px 4px;
                vertical-align: top;
              }
              th {
                background: #eee;
                font-weight: bold;
                text-align: left;
                padding: 4px 4px;
              }
              tr:nth-child(even) {
                background: #f9f9f9;
              }
              .text-center { text-align: center; }
              .text-right { text-align: right; }
              .bold { font-weight: bold; }
              .small { font-size: 9px; }
              .margin-bottom-12 { margin-bottom: 12px; }
              .no-print { display: none !important; }
              @media print {
                body { margin: 0; padding: 0; }
                .container { max-width: 100%; }
              }
            </style>
          </head>
          <body>
            ${printContent}
          </body>
          </html>
        `);
        iframeDoc.close();
      }
    }
  }, [title, printContent]);

  // Explicit print function - caller invokes this, not useEffect
  const print = () => {
    if (isPrinting) return;
    setIsPrinting(true);
    if (iframeRef.current) {
      const iframe = iframeRef.current;
      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      const iframeWindow = iframe.contentWindow;
      if (iframeDoc && iframeWindow) {
        // Wait for fonts/render, then print
        setTimeout(() => {
          if (iframeWindow && iframeWindow.focus) {
            iframeWindow.focus();
          }
          if (iframeWindow && iframeWindow.print) {
            setTimeout(() => iframeWindow.print(), 100);
          }
          setIsPrinting(false);
        }, 500);
      } else {
        setIsPrinting(false);
      }
    } else {
      setIsPrinting(false);
    }
  };

  return <iframe ref={iframeRef} style={{ display: 'none' }} />;
}