// The `approvals` Edge Function. All logic is in handler.ts, which the tests import directly.
import { handler } from './handler.ts';

Deno.serve(handler);
