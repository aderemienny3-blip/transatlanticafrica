import { riskScore, overdueRisks } from './schema.mjs';
import { isoWeek } from './time.mjs';

const pct = (p) => (p === null ? 'no data' : `${Math.round(p * 100)}%`);
const mark = { pass: '✅', fail: '❌', unknown: '❔', passed: '✅ PASSED', open: '🔶 OPEN', locked: '🔒 LOCKED', unknown_gate: '❔ NO DATA' };

export function deltas(current, previous) {
  const out = {};
  for (const [k, v] of Object.entries(current)) {
    const p = previous?.[k];
    out[k] = v === null || p === null || p === undefined ? null : v - p;
  }
  return out;
}

export function buildReview({ os, metrics, previous, gates, okrs, actions, decisions, now = new Date() }) {
  const d = deltas(metrics.values, previous?.values);
  const L = [];
  L.push(`# Weekly review ${isoWeek(now)}`, '', `Generated ${now.toISOString().slice(0, 10)} · data from ${metrics.sources.database ? 'files and database' : 'files only (no database connected)'}`, '');
  L.push('## This week\'s top priorities', '');
  if (actions.length) actions.forEach((a, i) => L.push(`${i + 1}. **${a.gate}** ${a.text} (${a.detail})`));
  else L.push('All gates are passed or have no open items. Review strategy.');
  L.push('', '## Stage gates', '');
  for (const g of gates) {
    L.push(`### ${g.id} ${g.name}: ${mark[g.status === 'unknown' ? 'unknown_gate' : g.status]}`);
    if (g.status === 'locked') L.push(`Locked until ${g.blockedBy.join(', ')} passes.`);
    for (const c of g.criteria) L.push(`- ${mark[c.status]} ${c.text}: ${c.detail}`);
    L.push('');
  }
  L.push('## Objectives', '');
  for (const o of okrs) {
    L.push(`### ${o.id} ${o.title}`);
    for (const k of o.keyResults) L.push(`- ${k.id} ${k.text}: ${k.actual === null ? 'no data' : `${k.actual} (target ${k.op} ${k.target})`} · ${pct(k.progress)}`);
    L.push('');
  }
  L.push('## Metrics and change since last review', '', '| Metric | Now | Change |', '|---|---|---|');
  for (const [k, v] of Object.entries(metrics.values)) L.push(`| ${k} | ${v ?? 'no data'} | ${d[k] === null ? '·' : d[k] > 0 ? '+' + d[k] : d[k]} |`);
  const overdue = overdueRisks(os.risks, now);
  L.push('', '## Risks', '');
  if (overdue.length) { L.push('**Overdue for review:**'); overdue.forEach((r) => L.push(`- ${r.id} ${r.title} (owner ${r.owner}, was due ${r.reviewBy})`)); L.push(''); }
  const top = [...os.risks.risks].sort((a, b) => riskScore(b) - riskScore(a)).slice(0, 3);
  L.push('Highest scoring:'); top.forEach((r) => L.push(`- ${r.id} ${r.title}: ${riskScore(r)}/25. Mitigation: ${r.mitigation}`));
  const open = decisions.filter((x) => /proposed|open/i.test(x.status));
  L.push('', '## Decisions waiting', '');
  if (open.length) open.forEach((x) => L.push(`- ${x.file}: ${x.title} (${x.status})`)); else L.push('None.');
  L.push('', '## Notes', '', '_Write what you learned, what surprised you, and what you will stop doing._', '');
  return L.join('\n');
}
