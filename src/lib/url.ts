/** A typed web address as a full http(s) URL, or null if it isn't one. "https://" is added when missing. */
export function normalizeUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  // new URL() accepts "https://hello" and reads "me@site.com" as a login, so check the host too.
  if (url.username || url.password) return null;
  return /^([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+[a-z]([a-z0-9-]*[a-z0-9])$/i.test(url.hostname) ? url.href : null;
}
