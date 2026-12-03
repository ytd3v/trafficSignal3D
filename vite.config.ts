import { defineConfig } from 'vite';

// base: './' keeps every asset path relative, so the built `dist/` folder can be
// dropped onto any static host (GitHub Pages, Netlify, Cloudflare Pages, a sub-folder).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
