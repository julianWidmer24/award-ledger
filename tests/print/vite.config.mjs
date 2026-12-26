// Run from the repo root (uses the app's own Vite and React plugin): see print.sh.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('.', import.meta.url));
export default { root, base: './', plugins: [react()], build: { outDir: fileURLToPath(new URL('../.print-out/site', import.meta.url)), emptyOutDir: true } };
