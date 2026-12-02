const B32 = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 symbols, no l/o/0/1 so codes read aloud cleanly

export function randomBase32(len: number): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += B32[b & 31];
  return out;
}

/** Sortable id: 10 chars of time + 12 random. */
export function newId(prefix = ''): string {
  const t = Date.now().toString(32).padStart(10, '0');
  return prefix + t + randomBase32(12);
}

export const shortCode = () => randomBase32(7);
