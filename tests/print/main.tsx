// Renders the printed record book for a fixture (?case=complete|incomplete) with the app's own styles.
// Built and printed to PDF by print.sh; never touches Supabase.
import { createRoot } from 'react-dom/client';
import '../../src/styles/organic.css';
import '../../src/styles/app.css';
import { bookModel } from '../../src/book';
import { levelById } from '../../src/data';
import { timeline } from '../../src/derive';
import { PrintBook } from '../../src/components/PrintBook';
import { completeSnapshot, incompleteSnapshot } from './fixtures';

const s = new URLSearchParams(location.search).get('case') === 'incomplete' ? incompleteSnapshot() : completeSnapshot();
const m = bookModel(s, levelById(s.profile.target_level), timeline(s.profile), 'participant@example.org');
createRoot(document.getElementById('root')!).render(
  <div className="app"><main className="app-main"><section className="screen book-screen"><p>Screen-only content (must not print)</p><PrintBook m={m} preview /></section></main></div>,
);
