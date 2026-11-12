import {defineConfig} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';
import {fileURLToPath} from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('./src', import.meta.url)),
  base: './',
  publicDir: false,
  envDir: false,
  envPrefix: [],
  plugins: [viteSingleFile()],
  build: {target: 'es2022', minify: false, sourcemap: false},
});
