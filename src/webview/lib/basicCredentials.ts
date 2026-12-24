export function encodeBasicCredentials(user: string, secret: string): string {
  const bytes = new TextEncoder().encode(`${user}:${secret}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

export function decodeBasicCredentials(value: string): { user: string; secret: string } | null {
  if (!value.startsWith('Basic ')) return null;

  try {
    const binary = atob(value.slice(6).trim());
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const delimiter = decoded.indexOf(':');
    if (delimiter < 0) return null;
    return { user: decoded.slice(0, delimiter), secret: decoded.slice(delimiter + 1) };
  } catch {
    return null;
  }
}
