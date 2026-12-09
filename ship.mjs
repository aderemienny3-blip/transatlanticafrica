#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const branchFlag = args.indexOf('--branch');
const customBranch = branchFlag >= 0 ? args[branchFlag + 1] : null;
const skipValidate = args.includes('--skip-validate');
const branchValueIndex = branchFlag >= 0 ? branchFlag + 1 : -1;
const message = args.find((a, i) => !a.startsWith('--') && i !== branchValueIndex);

const say = (s = '') => console.log(s);
const fail = (s) => { console.error('\nSTOPPED: ' + s + '\n'); process.exit(1); };
const git = (...a) => spawnSync('git', a, { encoding: 'utf8' });
const gitOut = (...a) => (git(...a).stdout || '').trim();
const gitRun = (...a) => spawnSync('git', a, { stdio: 'inherit' }).status === 0;
const runNode = (script) => spawnSync(process.execPath, [script], { stdio: 'inherit' }).status === 0;

if (!message) fail('Add a short description of your change, for example:\n  node ship.mjs "Fix Nasty C and Octopizzo status"');
if (!existsSync('package.json') || !existsSync('.git')) fail('Run this from your project folder (the one with package.json).');
if (!gitOut('config', 'user.email')) {
  fail('Git does not know who you are yet. Run these two lines with your own details, then try again:\n  git config --global user.email "you@example.com"\n  git config --global user.name "Your Name"');
}

let branch = gitOut('rev-parse', '--abbrev-ref', 'HEAD');
if (branch === 'main' || branch === 'master' || customBranch) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})(\d{4})$/, '$1-$2');
  const name = customBranch || `update-${stamp}`;
  if (!gitRun('switch', '-c', name)) fail(`Could not create the branch "${name}". Does it already exist? Try --branch another-name`);
  branch = name;
  say(`Working on new branch: ${branch} (main stays untouched)`);
} else {
  say(`Working on branch: ${branch}`);
}

say('\n--- Building stats and chart ---');
for (const script of ['scripts/compute-stats.mjs', 'engine/chart/compute-chart.mjs']) {
  if (existsSync(script) && !runNode(script)) fail(`${script} failed. Read the message above.`);
}
if (!skipValidate && existsSync('scripts/validate-data.mjs')) {
  say('\n--- Checking data against the sourcing rules ---');
  if (!runNode('scripts/validate-data.mjs')) {
    fail('The data check found errors (listed above). Fix them, then run this again.');
  }
}

say('\n--- Saving to GitHub ---');
gitRun('add', '-A');
if (!gitOut('status', '--porcelain')) {
  say('Nothing new to save. Everything is already committed.');
} else {
  if (!gitRun('commit', '-m', message)) fail('The commit failed. Read the message above.');
}
if (!gitRun('push', '-u', 'origin', branch)) {
  fail('The push failed. If a browser window asked you to sign in to GitHub, finish that and run this again.');
}

const remote = gitOut('remote', 'get-url', 'origin').replace(/\.git$/, '').replace(/^git@github\.com:/, 'https://github.com/');
say('\nDONE. Your work is on GitHub in the branch: ' + branch);
if (remote.startsWith('https://github.com/')) {
  say('\nOpen a pull request (review, then Merge to go live):\n   ' + `${remote}/compare/main...${branch}?expand=1`);
}