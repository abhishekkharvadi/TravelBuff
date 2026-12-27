import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Emits `dist/precache-manifest.json` containing the exact hashed JS/CSS chunks
 * required for cold-start boot AND offline-first Trip Mode (excluding heavy
 * on-demand datasets like airports-data and atlas-geo).
 */
function tripModePrecachePlugin() {
  return {
    name: 'travelbuff-tripmode-precache-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set();
      const visited = new Set();

      const collectChunkDeps = (fileName) => {
        if (!fileName || visited.has(fileName)) return;
        visited.add(fileName);
        const item = bundle[fileName];
        if (!item) return;

        assets.add(`/${fileName}`);

        if (item.type === 'chunk') {
          if (Array.isArray(item.imports)) {
            for (const imp of item.imports) {
              collectChunkDeps(imp);
            }
          }
          if (item.viteMetadata?.importedCss) {
            for (const cssFile of item.viteMetadata.importedCss) {
              assets.add(`/${cssFile}`);
            }
          }
        }
      };

      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type !== 'chunk') continue;
        const facade = String(item.facadeModuleId || '').replace(/\\/g, '/');
        if (
          item.isEntry ||
          facade.endsWith('/src/components/TripMode.jsx')
        ) {
          collectChunkDeps(fileName);
        }
      }

      // Also include root CSS bundles emitted in dist/assets
      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type === 'asset' && fileName.endsWith('.css')) {
          assets.add(`/${fileName}`);
        }
      }

      const manifest = {
        generatedAt: new Date().toISOString(),
        assets: Array.from(assets).sort()
      };

      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify(manifest, null, 2)
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), tripModePrecachePlugin()],
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
        ws: true
      },
      '/uploads': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        secure: false
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/dexie')) {
            return 'dexie-vendor';
          }
          if (id.includes('node_modules/leaflet')) {
            return 'leaflet-vendor';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'icons-vendor';
          }
          if (id.includes('worldAtlasGeo.json')) {
            return 'atlas-geo';
          }
          if (id.includes('airports.json')) {
            return 'airports-data';
          }
        }
      }
    }
  }
});
