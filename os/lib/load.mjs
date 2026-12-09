import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const readJson = (path, fallback = null) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);

export function loadOS(root = '.') {
  const dir = join(root, 'os');
  return {
    root,
    config: readJson(join(dir, 'config.json')),
    okrs: readJson(join(dir, 'okrs.json'), { objectives: [] }),
    roles: readJson(join(dir, 'roles.json'), { roles: [], rules: [] }),
    risks: readJson(join(dir, 'risks.json'), { risks: [] }),
    attestations: readJson(join(dir, 'attestations.json'), { attestations: [] }),
  };
}

export function listDecisions(root = '.') {
  const dir = join(root, 'os', 'decisions');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d{4}-.+\.md$/.test(f)).sort().map((f) => {
    const text = readFileSync(join(dir, f), 'utf8');
    const title = (text.match(/^#\s+(.+)$/m) || [, f])[1];
    const status = (text.match(/^Status:\s*(.+)$/im) || [, 'unknown'])[1].trim();
    return { file: f, title, status };
  });
}
