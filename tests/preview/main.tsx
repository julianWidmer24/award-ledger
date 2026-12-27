// The real app, with src/store.tsx and src/lib/supabase.ts swapped for made-up data
// (vite.config.mjs). For screenshots only: never touches Supabase. See shots.sh.
import { createRoot } from 'react-dom/client';
import '../../src/styles/organic.css';
import '../../src/styles/app.css';
import '../../src/styles/motion.css';
import { App } from '../../src/App';

createRoot(document.getElementById('root')!).render(<App />);
