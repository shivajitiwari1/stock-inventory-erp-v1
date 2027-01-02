import type { NextConfig } from "next";

const securityHeaders = [
  { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'"+(process.env.NODE_ENV==='development'?" 'unsafe-eval'":"")+"; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', 'tesseract.js', 'sharp', 'pdfjs-dist', '@tesseract.js-data/eng'],
  // Tesseract loads its traineddata and wasm core from node_modules at runtime;
  // include them in the serverless function bundle (Vercel file tracing).
  outputFileTracingIncludes: {
    '/api/ocr/**': [
      './node_modules/@tesseract.js-data/eng/**/*',
      './node_modules/tesseract.js-core/**/*',
      // The OCR worker thread and the PDF worker are loaded by path at runtime,
      // so file tracing cannot discover them or their dependencies.
      './node_modules/tesseract.js/src/**/*',
      './node_modules/{bmp-js,is-url,wasm-feature-detect,regenerator-runtime,zlibjs,node-fetch,whatwg-url,tr46,webidl-conversions}/**/*',
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
