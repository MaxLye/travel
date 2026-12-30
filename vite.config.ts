import fs from 'node:fs';
import { defineConfig, transformWithOxc, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

// dev 直接送出开发中的程式码时，也带上跟正式版一样的安全标头，被挡的东西在 dev 就会发现
const headers: Plugin = { name: 'site-headers', configureServer: s => { s.middlewares.use((req, res, next) => {
  for (const l of fs.readFileSync('public/_headers', 'utf8').split('\n/')[0].split('\n').slice(1)) { const i = l.indexOf(':'); if (i > 0) res.setHeader(l.slice(0, i).trim(), l.slice(i + 1).trim()); }
  next();
}); } };
// 离线外壳的原始码是 src/sw.ts，网址固定是 /sw.js：正式版由建置产生（见 input），dev 在有人读的时候即时转换
const worker: Plugin = { name: 'sw', configureServer: s => { s.middlewares.use('/sw.js', (_, res, next) => {
  transformWithOxc(fs.readFileSync('src/sw.ts', 'utf8'), 'sw.ts').then(r => { res.setHeader('Content-Type', 'text/javascript'); res.setHeader('Cache-Control', 'no-cache'); res.end(r.code); }, next);
}); } };
const cacheDir = process.env.VITE_CACHE || 'node_modules/.vite';
export default defineConfig({
  plugins: [vue(), headers, worker], cacheDir,
  build: { assetsInlineLimit: 0, rollupOptions: { input: { main: 'index.html', sw: 'src/sw.ts' }, output: { entryFileNames: c => c.name === 'sw' ? 'sw.js' : 'assets/m-[hash].js', chunkFileNames: 'assets/m-[name]-[hash].js', assetFileNames: 'assets/m-[name]-[hash][extname]' } } },
  optimizeDeps: { include: ['leaflet'], exclude: ['@jsquash/webp'] }, // webp 的 wasm 要照原本的位置读
  server: {
    host: '127.0.0.1', port: 3109, strictPort: true, allowedHosts: (process.env.VITE_HOST || '').split(',').filter(Boolean), // 想用网域打开开发中的画面时，把网域写在 VITE_HOST
    fs: { allow: ['index.html', 'src', 'shared', 'public', 'node_modules', cacheDir] }, // 只送画面用到的，后端程式码不送
    proxy: { '/api': { target: process.env.API || 'http://127.0.0.1:3108', ws: true } }, 
  },
});
