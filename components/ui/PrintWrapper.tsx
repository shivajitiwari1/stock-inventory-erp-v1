'use client';

import { useEffect, useRef } from 'react';

/**
 * PrintWrapper - Reusable print utility that opens the native browser
 * print dialog directly without opening a new tab.
 * 
 * Uses a hidden iframe to capture print content with @media print CSS.
 * After print, the main page retains focus and state.
 * 
 * @param title Document title for the print preview
 * @param printContent HTML content to print (should include @media print styles)
 * @returns Ref to the iframe element
 */
export function PrintWrapper({ title, printContent }: { title: string; printContent: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!iframeRef.current) return;

    const iframe = iframeRef.current;
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const iframeWindow = iframe.contentWindow;

    if (!iframeDoc) return;

    // Write print content to iframe
    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${title}</title>
        <style>
          /* Base styles */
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
          
          .float-left {
            float: left;
          }
          
          .float-right {
            float: right;
          }
          
          .clearfix::after {
            content: "";
            clear: both;
            display: table;
          }
          
          .text-center {
            text-align: center;
          }
          
          .text-right {
            text-align: right;
          }
          
          .bold {
            font-weight: bold;
          }
          
          .small {
            font-size: 9px;
          }
          
          .margin-bottom-12 {
            margin-bottom: 12px;
          }
          
          .no-print {
            display: none !important;
          }
          
          /* A4 page content max width */
          @media print {
            body {
              margin: 0;
              padding: 0;
            }
            
            .container {
              max-width: 100%;
            }
          }
        </style>
      </head>
      <body>
        ${printContent}
      </body>
      </html>
    `);
    iframeDoc.close();

    // Wait for fonts to load, then print
    setTimeout(() => {
      if (iframeWindow && iframeWindow.focus) {
        iframeWindow.focus();
      }
      if (iframeWindow && iframeWindow.print) {
        setTimeout(() => iframeWindow.print(), 100);
      }
    }, 500);
  }, [title, printContent]);

  return <iframe ref={iframeRef} style={{ display: 'none' }} />;
}

/****
 * Usage:
 * 
 * const printContent = `
 *   <div class="container">
 *     <h1>Daily Material Register</h1>
 *     <div class="grid grid-2">
 *       <div><b>Doc No:</b> ${docNo}</div><div><b>Date:</b> ${date}</div>
 *     </div>
 *     <table>
 *       <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
 *       <tbody>${rows.map(r => `<tr><td>${r.name}</td><td class="text-center">${r.qty}</td><td class="text-right">${r.rate}</td><td class="text-right">${r.total}</td></tr>`).join('')}</tbody>
 *     </table>
 *   </div>
 * `;
 * 
 * const printRef = usePrint({ title: docNo, printContent });
 * 
 * return (
 *   <div>
 *     <button onClick={() => printRef.current?.click()} ...>Print</button>
 *     {/* iframe is hidden, clicking doesn't affect UI */}
 *   </div>
 * );
 *****/