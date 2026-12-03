const CMP = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '==': (a, b) => a === b };

const monthsBetween = (from, to) => (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth()) - (to.getUTCDate() < from.getUTCDate() ? 1 : 0);

export function findAttestation(list, id, maxAgeMonths, now = new Date()) {
  const mine = (list ?? []).filter((a) => a.id === id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!mine.length) return { status: 'fail', reason: 'not attested' };
  const a = mine[0];
  if (maxAgeMonths && monthsBetween(new Date(a.date), now) >= maxAgeMonths) return { status: 'fail', reason: `expired (${a.date}, valid ${maxAgeMonths} months)`, attestation: a };
  return { status: 'pass', attestation: a };
}

export function evaluateCriterion(c, metrics, attestations, now = new Date()) {
  if (c.attest) {
    const r = findAttestation(attestations, c.attest, c.maxAgeMonths, now);
    return { text: c.text, kind: 'attestation', status: r.status, detail: r.reason ?? `by ${r.attestation.by} on ${r.attestation.date}`, gap: r.status === 'pass' ? 0 : 1 };
  }
  const actual = metrics[c.metric];
  if (actual === null || actual === undefined) return { text: c.text, kind: 'metric', status: 'unknown', actual: null, target: c.value, detail: 'no data', gap: 1 };
  const ok = CMP[c.op](actual, c.value);
  // Integrity limits (<=) are broken rules, so they sort first; shortfalls (>=) sort by how close they are.
  const gap = ok ? 0 : c.op === '>=' ? Math.min(1, (c.value - actual) / Math.max(c.value, 1)) : 0.01;
  return { text: c.text, kind: 'metric', status: ok ? 'pass' : 'fail', actual, target: c.value, op: c.op, detail: `${actual} (need ${c.op} ${c.value})`, gap };
}

/** Evaluates every gate in order. A gate cannot pass, and finance cannot be enabled, until its prerequisites pass. */
export function evaluateGates(config, metrics, attestations, now = new Date()) {
  const out = [];
  const byId = new Map();
  for (const g of config.gates) {
    const criteria = g.criteria.map((c) => evaluateCriterion(c, metrics, attestations, now));
    const blockedBy = (g.requires ?? []).filter((id) => byId.get(id)?.status !== 'passed');
    let status;
    if (blockedBy.length) status = 'locked';
    else if (criteria.every((c) => c.status === 'pass')) status = 'passed';
    else if (criteria.some((c) => c.status === 'fail')) status = 'open';
    else status = 'unknown';
    const res = { id: g.id, name: g.name, why: g.why, status, blockedBy, criteria };
    out.push(res);
    byId.set(g.id, res);
  }
  return out;
}

/** The unmet criteria closest to done in the earliest open gate: what to work on this week. */
export function nextActions(gates, limit = 3) {
  const open = gates.find((g) => g.status === 'open' || g.status === 'unknown');
  if (!open) return [];
  return open.criteria.filter((c) => c.status !== 'pass').sort((a, b) => a.gap - b.gap).slice(0, limit).map((c) => ({ gate: open.id, text: c.text, detail: c.detail }));
}

export function okrProgress(okrs, metrics) {
  return okrs.objectives.map((o) => ({
    id: o.id, title: o.title,
    keyResults: o.keyResults.map((k) => {
      const actual = metrics[k.metric];
      if (actual === null || actual === undefined) return { ...k, actual: null, progress: null, status: 'no data' };
      const done = CMP[k.op](actual, k.target);
      const progress = k.op === '>=' ? Math.min(1, actual / Math.max(k.target, 1)) : done ? 1 : 0;
      return { ...k, actual, progress, status: done ? 'done' : 'in progress' };
    }),
  }));
}
