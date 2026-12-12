import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import nightTheme from './night-theme.plugin';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), nightTheme()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Découpage par bibliothèque. Les paquets partagés (react, react-dom, clsx...) vont dans « vendor-react » :
          // ainsi la page de démarrage ne charge plus les graphiques (recharts) ni le PDF (jspdf) qui ne servent qu'aux pages.
          manualChunks(id: string) {
            // Utilitaires internes de Vite/Rollup : dans le petit chunk de base, sinon ils atterrissent dans « vendor-pdf » (900 Ko).
            if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers') || id.includes('vite/modulepreload-polyfill')) return 'vendor-react';
            if (!id.includes('node_modules')) return undefined;
            const tail = id.split('node_modules/').pop() || '';
            const pkg = tail.startsWith('@') ? tail.split('/').slice(0, 2).join('/') : tail.split('/')[0];
            if (['react', 'react-dom', 'scheduler', 'react-is', 'use-sync-external-store', '@babel/runtime', 'clsx', 'tailwind-merge'].includes(pkg)) return 'vendor-react';
            if (pkg === 'three') return 'vendor-three';
            if (pkg === 'motion' || pkg === 'framer-motion' || pkg.startsWith('motion-')) return 'vendor-motion';
            if (pkg === 'lucide-react') return 'vendor-lucide';
            if (pkg === 'firebase' || pkg.startsWith('@firebase')) return 'vendor-firebase';
            if (pkg === 'exceljs') return 'vendor-excel';
            if (['jspdf', 'html2canvas', 'fflate', 'fast-png', 'iobuffer', 'pako'].includes(pkg)) return 'vendor-pdf';
            if (
              ['recharts', 'es-toolkit', 'immer', 'redux', 'redux-thunk', 'react-redux', '@reduxjs/toolkit', 'reselect', 'decimal.js-light', 'eventemitter3', 'tiny-invariant', 'internmap'].includes(pkg) ||
              pkg.startsWith('d3-')
            ) return 'vendor-recharts';
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
