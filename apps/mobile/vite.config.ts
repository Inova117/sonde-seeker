import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('lucide-react')) {
            return 'vendor-icons';
          }
          if (id.includes('jsqr')) {
            return 'vendor-qr';
          }
          if (
            id.includes('@solana') ||
            id.includes('@noble') ||
            id.includes('bs58') ||
            id.includes('base-x') ||
            id.includes('buffer') ||
            id.includes('bn.js') ||
            id.includes('superstruct') ||
            id.includes('jayson') ||
            id.includes('rpc-websockets')
          ) {
            return 'vendor-solana';
          }
          if (id.includes('@capacitor')) {
            return 'vendor-capacitor';
          }
          return undefined;
        },
      },
    },
  },
});
