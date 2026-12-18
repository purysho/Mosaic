import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Adds a meta CSP to production builds only, because Vite's dev client uses inline modules. */
function productionCsp(): Plugin {
  return {
    name: 'mosaic-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<!-- csp-placeholder -->',
        `<meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  // Relative base keeps the same build working at a domain root and at /Mosaic/ on GitHub Pages.
  base: './',
  plugins: [react(), productionCsp()],
  build: {
    target: 'es2022',
    sourcemap: false,
    cssCodeSplit: true,
  },
});
