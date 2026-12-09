import { METRIC_IDS } from './metrics.mjs';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Checks the OS files agree with each other and with the rules. Returns a list of readable problems. */
export function validateOS(os, gates = null) {
  const errors = [];
  const { config, okrs, roles, risks, attestations } = os;
  if (!config) return ['os/config.json is missing'];
  const roleIds = new Set(roles.roles.map((r) => r.id));
  const unitIds = new Set(config.units.map((u) => u.id));
  const gateIds = new Set();

  for (const u of config.units) if (!roleIds.has(u.owner)) errors.push(`unit "${u.id}" owner "${u.owner}" is not a role in roles.json`);

  for (const g of config.gates) {
    if (gateIds.has(g.id)) errors.push(`duplicate gate id ${g.id}`);
    for (const r of g.requires ?? []) if (!gateIds.has(r)) errors.push(`gate ${g.id} requires ${r}, which must be defined earlier`);
    gateIds.add(g.id);
    if (!g.criteria?.length) errors.push(`gate ${g.id} has no criteria`);
    for (const c of g.criteria ?? []) {
      if (c.attest) { if (!c.text) errors.push(`gate ${g.id}: attestation criterion needs text`); continue; }
      if (!METRIC_IDS.includes(c.metric)) errors.push(`gate ${g.id}: unknown metric "${c.metric}"`);
      if (!['>=', '<=', '=='].includes(c.op)) errors.push(`gate ${g.id}: bad operator "${c.op}"`);
      if (typeof c.value !== 'number') errors.push(`gate ${g.id}: value must be a number for "${c.text}"`);
    }
  }

  for (const o of okrs.objectives) {
    if (o.unit && !unitIds.has(o.unit)) errors.push(`objective ${o.id}: unknown unit "${o.unit}"`);
    for (const k of o.keyResults) {
      if (!METRIC_IDS.includes(k.metric)) errors.push(`key result ${k.id}: unknown metric "${k.metric}"`);
      if (typeof k.target !== 'number') errors.push(`key result ${k.id}: target must be a number`);
    }
  }

  const riskIds = new Set();
  for (const r of risks.risks) {
    if (riskIds.has(r.id)) errors.push(`duplicate risk id ${r.id}`);
    riskIds.add(r.id);
    if (!roleIds.has(r.owner)) errors.push(`risk ${r.id}: owner "${r.owner}" is not a role`);
    if (!ISO.test(r.reviewBy ?? '')) errors.push(`risk ${r.id}: reviewBy must be YYYY-MM-DD`);
    for (const k of ['impact', 'likelihood']) if (!(r[k] >= 1 && r[k] <= 5)) errors.push(`risk ${r.id}: ${k} must be 1 to 5`);
    if (!r.mitigation) errors.push(`risk ${r.id}: needs a mitigation`);
  }

  for (const rule of roles.rules) for (const r of rule.requires) if (!roleIds.has(r)) errors.push(`rule "${rule.action}" requires unknown role "${r}"`);

  for (const a of attestations.attestations) {
    for (const k of ['id', 'by', 'date', 'evidence']) if (!a[k]) errors.push(`attestation "${a.id ?? '?'}" is missing "${k}"`);
    if (a.date && !ISO.test(a.date)) errors.push(`attestation "${a.id}": date must be YYYY-MM-DD`);
  }

  // The hard stop: live finance may only be switched on after gate G3 passes.
  if (config.finance?.liveEnabled) {
    const g3 = gates?.find((g) => g.id === 'G3');
    if (!g3 || g3.status !== 'passed') errors.push('finance.liveEnabled is true but gate G3 has not passed. Live artist finance is blocked until every legal item is attested.');
  }
  return errors;
}

export const riskScore = (r) => r.impact * r.likelihood;
export const overdueRisks = (risks, now = new Date()) => risks.risks.filter((r) => new Date(r.reviewBy) < now);
