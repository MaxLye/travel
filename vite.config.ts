import fs from 'node:fs';
import { defineConfig, transformWithOxc, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

// When dev serves the source code directly, send the same security headers as the live site, so anything that would be blocked shows up during development
const headers: Plugin = { name: 'site-headers', configureServer: s => { s.middlewares.use((req, res, next) => {
  for (const l of fs.readFileSync('public/_headers', 'utf8').split('\n/')[0].split('\n').slice(1)) { const i = l.indexOf(':'); if (i > 0) res.setHeader(l.slice(0, i).trim(), l.slice(i + 1).trim()); }
  next();
}); } };
// The offline shell is written in src/sw.ts and always served at /sw.js: the build produces it (see input), dev converts it when asked for
const worker: Plugin = { name: 'sw', configureServer: s => { s.middlewares.use('/sw.js', (_, res, next) => {
  transformWithOxc(fs.readFileSync('src/sw.ts', 'utf8'), 'sw.ts').then(r => { res.setHeader('Content-Type', 'text/javascript'); res.setHeader('Cache-Control', 'no-cache'); res.end(r.code); }, next);
}); } };
const cacheDir = process.env.VITE_CACHE || 'node_modules/.vite';
export default defineConfig({
  plugins: [vue(), headers, worker], cacheDir,
  build: { assetsInlineLimit: 0, rollupOptions: { input: { main: 'index.html', sw: 'src/sw.ts' }, output: { entryFileNames: c => c.name === 'sw' ? 'sw.js' : 'assets/m-[hash].js', chunkFileNames: 'assets/m-[name]-[hash].js', assetFileNames: 'assets/m-[name]-[hash][extname]' } } },
  optimizeDeps: { include: ['leaflet'], exclude: ['@jsquash/webp'] }, // The webp wasm has to be read from its original location
  server: {
    host: '127.0.0.1', port: 3109, strictPort: true, allowedHosts: (process.env.VITE_HOST || '').split(',').filter(Boolean), // To open the development page at a domain name, put the domain in VITE_HOST
    fs: { allow: ['index.html', 'src', 'shared', 'public', 'node_modules', cacheDir] }, // Only serve what the page uses, never the server code
    proxy: { '/api': { target: process.env.API || 'http://127.0.0.1:3108', ws: true } }, 
  },
});
