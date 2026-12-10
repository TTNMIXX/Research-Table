import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import path from 'node:path';

const rootDir = import.meta.dirname;

export default defineConfig({
  root: path.resolve(rootDir, 'src/web'),
  plugins: [preact(), viteSingleFile()],
  resolve: {
    alias: {
      '@shared': path.resolve(rootDir, 'src/shared'),
    },
  },
  build: {
    outDir: path.resolve(rootDir, 'dist'),
    emptyOutDir: false,
    target: 'es2022',
    assetsInlineLimit: 10000000,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.resolve(rootDir, 'src/web/ui.html'),
    },
  },
});
