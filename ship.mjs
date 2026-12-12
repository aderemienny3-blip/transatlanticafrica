#!/usr/bin/env node
// One command to check, build and push your work to GitHub (and so to Vercel).
//   node ship.mjs "what you changed"
//   node ship.mjs "what you changed" --branch my-branch-name
//   node ship.mjs "what you changed" --skip-validate        (only if you must)
//
// What it does, in order:
//   1. Refuses to push straight to main (it makes a new branch instead).
//   2. Builds the stats and chart, and checks the data against your sourcing rules. Stops if it breaks them.
//   3. Commits everything and pushes the branch to GitHub.
//   4. Prints the link to open a pull request. Vercel builds a preview of the branch automatically.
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
if (!existsSync('package.json') || !existsSync('.git')) fail('Run this from your project folder (the one with package.json), inside VS Code\'s terminal.');
if (!gitOut('config', 'user.email')) {
  fail('Git does not know who you are yet. Run these two lines with your own details, then try again:\n  git config --global user.email "you@example.com"\n  git config --global user.name "Your Name"');
}

// 1. Branch
let branch = gitOut('rev-parse', '--abbrev-ref', 'HEAD');
if (branch === 'main' || branch === 'master' || customBranch) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})(\d{4})$/, '$1-$2');
  const name = customBranch || `update-${stamp}`;
  const exists = git('rev-parse', '--verify', '--quiet', `refs/heads/${name}`).status === 0;
  if (!gitRun('switch', ...(exists ? [] : ['-c']), name)) fail(`Could not switch to the branch "${name}". Read the message above, or try --branch another-name`);
  branch = name;
  say(`Working on branch: ${branch} (main stays untouched)`);
} else {
  say(`Working on branch: ${branch}`);
}

// 2. Build and check
say('\n--- Building stats and chart ---');
for (const script of ['scripts/compute-stats.mjs', 'engine/chart/compute-chart.mjs']) {
  if (existsSync(script) && !runNode(script)) fail(`${script} failed. Read the message above.`);
}
if (!skipValidate && existsSync('scripts/validate-data.mjs')) {
  say('\n--- Checking data against the sourcing rules ---');
  if (!runNode('scripts/validate-data.mjs')) {
    fail('The data check found errors (listed above). Fix them, then run this again.\nMost errors name the artist and say exactly what is missing.');
  }
}

// 3. Commit and push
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

// 4. Links
const remote = gitOut('remote', 'get-url', 'origin').replace(/\.git$/, '').replace(/^git@github\.com:/, 'https://github.com/');
say('\nDONE. Your work is on GitHub in the branch: ' + branch);
if (remote.startsWith('https://github.com/')) {
  say('\n1. Open a pull request (review, then Merge to go live):\n   ' + `${remote}/compare/main...${branch}?expand=1`);
  say('\n2. Vercel is building a preview of this branch now. Find it under Deployments in your Vercel project,\n   or in the pull request page once you open it.');
}
say('\nSee START-HERE.md for the next step.\n');
