import { randomBytes } from 'node:crypto'
// No 0/O/1/I/L so a reference read aloud or copied by hand is not misread.
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newRef(): string {
  let s = ''
  for (const b of randomBytes(10)) s += ALPHA[b % ALPHA.length]
  return 'TAW-' + s
}
export const REF_RE = /^TAW-[A-Z0-9]{10}$/
