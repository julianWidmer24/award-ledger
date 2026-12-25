// Same rule as public.is_email() in the approvals migration and isEmail() in the Edge Function.
export const isEmail = (v: string) =>
  v.length <= 254 && /^[^@\s<>()",;]+@[^@\s<>()",;]+\.[^@\s<>()",;]{2,}$/.test(v);

/** An email address found in free text (e.g. an old "Email or phone" field), or null. */
export const emailIn = (text: string | null | undefined) => {
  const m = (text ?? '').match(/[^@\s<>()",;:]+@[^@\s<>()",;:]+\.[a-z]{2,}/i);
  return m && isEmail(m[0]) ? m[0].toLowerCase() : null;
};
