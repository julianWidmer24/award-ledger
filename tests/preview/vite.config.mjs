// Builds the preview: the real app with the store and Supabase client swapped for made-up data.
// Run from the repo root (uses the app's own Vite and React plugin): see shots.sh.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';

const here = fileURLToPath(new URL('.', import.meta.url));
const src = resolve(here, '../../src');
const swaps = {
  [resolve(src, 'store.tsx')]: resolve(here, 'fakeStore.tsx'),
  [resolve(src, 'lib/supabase.ts')]: resolve(here, 'fakeSupabase.ts'),
};

const swap = {
  name: 'preview-swap',
  enforce: 'pre',
  async resolveId(id, importer, opts) {
    if (!importer || importer.startsWith(here)) return null;
    const r = await this.resolve(id, importer, { ...opts, skipSelf: true });
    return r && swaps[r.id] ? swaps[r.id] : null;
  },
};

// publicDir: the app's own public/ folder (logo, icons), which Vite would otherwise look for under tests/preview.
export default { root: here, base: './', publicDir: resolve(here, '../../public'), plugins: [swap, react()], build: { outDir: fileURLToPath(new URL('../.preview-out', import.meta.url)), emptyOutDir: true } };
