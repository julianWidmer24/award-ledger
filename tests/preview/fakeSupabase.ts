// Stands in for src/lib/supabase.ts in the preview: configured, but with no client.
export const isConfigured = true;
export const supabase = {} as never;
export function errorMessage(e: unknown): string {
  return typeof e === 'string' ? e : (e as { message?: string })?.message || 'Something went wrong.';
}
