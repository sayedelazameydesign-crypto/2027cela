import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// base "./" keeps asset paths relative, so the same build works on any host or sub-path.
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        index: page('./index.html'),
        privacy: page('./privacy.html'),
        arIndex: page('./ar/index.html'),
        arPrivacy: page('./ar/privacy.html'),
      },
    },
  },
  // Allow the sandbox preview host; the server is bound to 0.0.0.0.
  server: { host: '0.0.0.0', allowedHosts: true },
  preview: { host: '0.0.0.0', allowedHosts: true },
});
