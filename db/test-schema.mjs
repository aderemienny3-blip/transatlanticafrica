// Tests the database design in an embedded Postgres. Run: npm i -D @electric-sql/pglite && node db/test-schema.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db = new PGlite();
await db.exec(readFileSync('' + new URL('./schema.sql', import.meta.url).pathname + '', 'utf8'));
console.log('schema loaded');
let pass = 0, fail = 0;
const expectOk = async (name, sql) => { try { await db.exec(sql); pass++; console.log('PASS ', name); } catch (e) { fail++; console.log('FAIL ', name, '->', e.message); } };
const expectErr = async (name, sql, match) => { try { await db.exec(sql); fail++; console.log('FAIL ', name, '(expected an error)'); } catch (e) { if (match && !new RegExp(match, 'i').test(e.message)) { fail++; console.log('FAIL ', name, '-> wrong error:', e.message); } else { pass++; console.log('PASS ', name, '->', e.message.slice(0, 90)); } } };

await expectOk('insert artist + signal', `insert into data.artists(id,name,country,city) values ('a1','Artist One','Senegal','Dakar'); insert into data.signals(artist_id,platform,metric,period,value,collection_method) values ('a1','audiomack','plays','2026-10',1000,'official_export');`);
await expectErr('bad period rejected', `insert into data.signals(artist_id,platform,metric,period,value,collection_method) values ('a1','spotify','plays','2026-13',1,'api');`, 'check');
await expectErr('negative value rejected', `insert into data.signals(artist_id,platform,metric,period,value,collection_method) values ('a1','spotify','plays','2026-10',-5,'api');`, 'check');
await expectOk('publish chart', `insert into data.chart_runs(period,methodology_version) values ('2026-10','1.0.0'); insert into data.chart_entries(run_id,artist_id,rank,score,confidence,components) values (1,'a1',1,80,0.9,'{}');`);
await expectErr('cannot edit published chart entry', `update data.chart_entries set rank = 2;`, 'permanent');
await expectErr('cannot delete published chart entry', `delete from data.chart_entries;`, 'permanent');
await expectErr('cannot edit chart run', `update data.chart_runs set methodology_version='9';`, 'permanent');
await expectErr('synthetic charts cannot be stored', `insert into data.chart_runs(period,methodology_version,synthetic) values ('2026-11','1.0.0',true);`, 'check');

await expectOk('simulation advance needs no licence or consent', `insert into finance.advances(artist_id,advance_usd,recoup_multiple,recoup_share,term_months,jurisdiction) values ('a1',5000,1.25,0.35,24,'NG');`);
await expectErr('real advance without licence or consent blocked', `insert into finance.advances(artist_id,status,advance_usd,recoup_multiple,recoup_share,term_months,jurisdiction) values ('a1','offered',5000,1.25,0.35,24,'NG');`);
await expectErr('real advance with licence but no consent blocked', `insert into finance.advances(artist_id,status,advance_usd,recoup_multiple,recoup_share,term_months,jurisdiction,licence_ref,terms_version) values ('a1','offered',5000,1.25,0.35,24,'NG','LIC-1','v1');`, 'consent');
await expectOk('grant consent', `insert into finance.consents(artist_id,scope,jurisdiction,evidence_ref,granted_at) values ('a1','financing_offer','NG','vault://consents/a1.pdf', now() - interval '1 day');`);
await expectErr('even WITH consent, no licence reference blocks it', `insert into finance.advances(artist_id,status,advance_usd,recoup_multiple,recoup_share,term_months,jurisdiction) values ('a1','offered',5000,1.25,0.35,24,'NG');`, 'check');
await expectOk('real advance now allowed', `insert into finance.advances(artist_id,status,advance_usd,recoup_multiple,recoup_share,term_months,jurisdiction,licence_ref,terms_version) values ('a1','offered',5000,1.25,0.35,24,'NG','LIC-1','v1');`);
await expectOk('revoke consent', `update finance.consents set revoked_at = now() where artist_id='a1';`);
await expectErr('after revoking, status change blocked', `update finance.advances set status='accepted' where status='offered';`, 'consent');
await expectErr('predatory share (90%) rejected', `insert into finance.advances(artist_id,advance_usd,recoup_multiple,recoup_share,term_months,jurisdiction) values ('a1',100,1.2,0.9,12,'NG');`, 'check');

await expectOk('audit log append', `insert into finance.audit_log(action) values ('test');`);
await expectErr('audit log is append-only', `update finance.audit_log set action='x';`, 'permanent');

// role firewall
await expectOk('editorial can read data', `set role editorial_rw; select * from data.artists; reset role;`);
await expectErr('editorial CANNOT read finance', `set role editorial_rw; select * from finance.advances;`, 'permission denied');
await db.exec('reset role;');
await expectErr('editorial cannot even see finance schema', `set role editorial_rw; select * from finance.consents;`, 'permission denied');
await db.exec('reset role;');
await expectErr('editorial cannot write data', `set role editorial_rw; insert into data.artists(id,name) values ('x','x');`, 'permission denied');
await db.exec('reset role;');
await expectErr('finance cannot alter charts', `set role finance_rw; insert into data.chart_runs(period,methodology_version) values ('2026-12','1.0.0');`, 'permission denied');
await db.exec('reset role;');
await expectOk('finance can read data', `set role finance_rw; select * from data.chart_entries; reset role;`);
await expectErr('finance cannot edit audit log', `set role finance_rw; update finance.audit_log set action='x';`, 'permission denied');
await db.exec('reset role;');
await expectOk('data team can add signals', `set role data_rw; insert into data.signals(artist_id,platform,metric,period,value,collection_method) values ('a1','spotify','plays','2026-10',5,'api'); reset role;`);
await expectErr('data team cannot touch finance', `set role data_rw; select * from finance.advances;`, 'permission denied');
await db.exec('reset role;');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
