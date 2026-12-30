// The real app, with src/store.tsx and src/lib/supabase.ts swapped for made-up data
// (vite.config.mjs). For screenshots only: never touches Supabase. See shots.sh.
import { createRoot } from 'react-dom/client';
import '../../src/styles/organic.css';
import '../../src/styles/app.css';
import '../../src/styles/motion.css';
import { App } from '../../src/App';

createRoot(document.getElementById('root')!).render(<App />);

// ?click=<css selector>[,<css selector>…] presses those buttons once the page has drawn,
// to photograph opened states (the level card, pace details).
const clicks = new URLSearchParams(location.search).get('click');
if (clicks) setTimeout(() => clicks.split(',').forEach(sel => document.querySelectorAll<HTMLElement>(sel).forEach(el => el.click())), 600);
