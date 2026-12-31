import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Emits `dist/precache-manifest.json` containing the exact hashed JS/CSS chunks
 * required for cold-start boot, instant HomePage launch, AND offline-first Trip Mode
 * (excluding heavy on-demand datasets like airports-data and atlas-geo).
 */
function appShellPrecachePlugin() {
  return {
    name: 'travelbuff-precache-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set();
      const visited = new Set();

      const collectChunkDeps = (fileName) => {
        if (!fileName || visited.has(fileName)) return;
        visited.add(fileName);
        const item = bundle[fileName];
        if (!item) return;

        // Never bloat cold-start precache with heavy on-demand geo/airport datasets
        if (fileName.includes('atlas-geo-') || fileName.includes('airports-data-')) {
          return;
        }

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
          facade.endsWith('/src/components/TripMode.jsx') ||
          facade.endsWith('/src/components/HomePage.jsx')
        ) {
          collectChunkDeps(fileName);
        }
      }

      // Include root CSS bundles emitted in dist/assets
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

/**
 * Zero-dependency build-time Brotli (.br) and Gzip (.gz) sidecar compressor
 * for static assets inside `dist/assets/` (>= 1 KB).
 */
function staticCompressionPlugin() {
  return {
    name: 'travelbuff-static-compression',
    apply: 'build',
    closeBundle() {
      const assetsDir = path.resolve(process.cwd(), 'dist', 'assets');
      if (!fs.existsSync(assetsDir)) return;
      const compressibleExts = new Set(['.js', '.css', '.svg', '.json']);
      const entries = fs.readdirSync(assetsDir);

      for (const name of entries) {
        const ext = path.extname(name).toLowerCase();
        if (!compressibleExts.has(ext)) continue;
        const fullPath = path.join(assetsDir, name);
        const stat = fs.statSync(fullPath);
        if (!stat.isFile() || stat.size < 1024) continue;

        const raw = fs.readFileSync(fullPath);
        const br = zlib.brotliCompressSync(raw, {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 6
          }
        });
        if (br.length < raw.length) {
          fs.writeFileSync(`${fullPath}.br`, br);
        }
        const gz = zlib.gzipSync(raw, { level: 9 });
        if (gz.length < raw.length) {
          fs.writeFileSync(`${fullPath}.gz`, gz);
        }
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), appShellPrecachePlugin(), staticCompressionPlugin()],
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
