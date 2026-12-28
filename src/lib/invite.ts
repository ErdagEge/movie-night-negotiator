export function extractInviteCode(input: string): string | null {
  const value = input.trim();
  if (/^[a-f0-9]{8}$/i.test(value)) return value.toLowerCase();
  try {
    const url = value.startsWith('/j/') ? new URL(value, 'https://local.invalid') : new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    return url.pathname.match(/^\/j\/([a-f0-9]{8})\/?$/i)?.[1].toLowerCase() ?? null;
  } catch {
    return null;
  }
}
