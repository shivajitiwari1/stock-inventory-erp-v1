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
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
