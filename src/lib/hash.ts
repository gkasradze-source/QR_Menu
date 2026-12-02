export async function sha256Hex(data: string | ArrayBuffer | Uint8Array): Promise<string> {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', buf as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Hash of the source-language text a translation was made from. */
export async function sourceHash(name: string, description = ''): Promise<string> {
  return (await sha256Hex(`${name.trim()}\u0000${description.trim()}`)).slice(0, 16);
}

export function normName(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s ]+/g, ' ')
    .replace(/[.,;:!?"'`´’“”()\-–—_/\\]+/g, '')
    .replace(/ /g, '')
    .trim();
}
