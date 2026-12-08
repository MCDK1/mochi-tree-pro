import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.SINGLE_FILE === '1';

export default defineConfig({
  base: './',
  plugins: isSingleFile ? [viteSingleFile()] : [],
  build: {
    outDir: isSingleFile ? 'dist-single' : 'dist',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    cssCodeSplit: !isSingleFile,
    assetsInlineLimit: isSingleFile ? 100_000_000 : 8192,
    rollupOptions: isSingleFile
      ? undefined
      : {
          output: {
            manualChunks: {
              three: ['three'],
              postfx: ['postprocessing']
            }
          }
        }
  }
});
