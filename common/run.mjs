// Common runner for the UEP Summit release suites. Same behaviour on Windows (cmd / PowerShell), macOS and Linux.
//
//   node common/run.mjs [suite] [org] [playwright options]
//
//   suite   r6.1 (default) | r6 | all | uep-2115 | r6.1-bugs | r6.1-visibility   (see SUITES below)
//   org     ueptest | sptest          default: TEST_ORG, else TEST_ENV from .env, else ueptest
//   e.g.    node common/run.mjs r6.1 sptest --headed
//           npm run test:r6.1 -- --grep TC-003
//
// Before any test starts it logs in once as the CRM Test Automation user (JWT, credentials in .env, see
// common/sf-auth.ts) and stops with the reason if the login fails, lands in another org, or is another user. Every
// record the suites create, edit or delete is then written by that user. Any --project option replaces the suite's
// projects. Allure results go to allure-results-<suite>-<org>-<timestamp> (ALLURE_RESULTS_DIR overrides); when the
// run ends the report is built next to it and opened in the browser (OPEN_REPORT=0 or CI only builds it).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';

const SUITES = {
  'r6.1': { label: 'R.6.1', prefix: 'r61', projects: ['r6.1-visibility', 'r6.1-donations', 'r6.1-bugs'] },
  'r6.1-visibility': { label: 'R.6.1 Visibility', prefix: 'r61', projects: ['r6.1-visibility'] },
  'uep-2115': { label: 'R.6.1 UEP-2115', prefix: 'r61', projects: ['r6.1-donations'] },
  'r6.1-bugs': { label: 'R.6.1 bug fixes', prefix: 'r61', projects: ['r6.1-bugs'] },
  r6: { label: 'R.6.0', prefix: 'r6', projects: ['uep-2807', 'uep-2808', 'r6-questions', 'r6-advancement'] },
};
SUITES.all = {
  label: 'R.6.0 + R.6.1',
  prefix: 'r6-all',
  projects: [...SUITES.r6.projects, ...SUITES['r6.1'].projects],
};

// The .ts helpers are loaded by Node's built-in type stripping (Node 22.18+).
if (!process.features.typescript) {
  console.error(`Node.js 22.18 or newer is needed (this is ${process.version}). Install the current LTS from https://nodejs.org.`);
  process.exit(2);
}

// Work from the repo root whatever folder this is started from: .env, the key path and Playwright resolve against it.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
dotenv.config({ path: path.join(root, '.env') });
process.env.UEP_REPO_ROOT = root;

// Silence only Node's 'module type not specified' notice for the .ts files.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (warning, ...rest) => (String(warning).includes('Module type of file') ? undefined : emitWarning(warning, ...rest));
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href);

// orgs.ts resolves TEST_ENV / TEST_ORG on load and throws on an unknown org: report that without a stack trace.
const { ORG_CONNECTIONS, ORG_KEYS, isOrgKey } = await load('common/orgs.ts').catch((err) => {
  console.error(`Stopped before running: ${err instanceof Error ? err.message : err}`);
  process.exit(2);
});
const { jwtLogin, whoAmI, automationUsername } = await load('common/sf-auth.ts');

// Leading positional arguments name the suite and / or the org, in any order. Everything else goes to Playwright.
const argv = process.argv.slice(2);
let suiteKey;
let orgArg;
while (argv.length && !argv[0].startsWith('-')) {
  const word = argv[0].trim().toLowerCase();
  if (!suiteKey && Object.hasOwn(SUITES, word)) suiteKey = word;
  else if (!orgArg && isOrgKey(word)) orgArg = word;
  else if (!suiteKey && !orgArg && !/[\\/]|\.spec|\.ts$/.test(word)) {
    // A typo in the suite or org must not quietly become a file filter that runs nothing.
    console.error(`Unknown suite or org "${argv[0]}". Suites: ${Object.keys(SUITES).join(', ')}. Orgs: ${ORG_KEYS.join(', ')}.`);
    console.error('Usage: node common/run.mjs [suite] [ueptest|sptest] [playwright options or spec file filters]');
    process.exit(2);
  } else break;
  argv.shift();
}
suiteKey ??= process.env.UEP_DEFAULT_SUITE?.trim().toLowerCase() || 'r6.1';
if (!Object.hasOwn(SUITES, suiteKey)) {
  console.error(`Unknown suite "${suiteKey}". Use one of: ${Object.keys(SUITES).join(', ')}.`);
  process.exit(2);
}
const requested = orgArg ?? (process.env.TEST_ORG?.trim() || process.env.TEST_ENV?.trim() || 'ueptest');
if (!isOrgKey(requested)) {
  console.error(`Unknown org "${requested}"${orgArg ? '' : ' (from TEST_ENV)'}. Use one of: ${ORG_KEYS.join(', ')}.`);
  console.error('Usage: node common/run.mjs [suite] [ueptest|sptest] [playwright options]');
  process.exit(2);
}
const key = requested.trim().toLowerCase();
const org = ORG_CONNECTIONS[key];
const suite = SUITES[suiteKey];
const listing = argv.includes('--list');

// Fail fast, before Playwright starts: same checks as common/org-session.ts.
let runAs = automationUsername(org);
if (!listing && /^<.*>$/.test(process.env[org.automation.clientIdEnv]?.trim() ?? '')) {
  console.error('Stopped before running: the .env in this folder is still the blank template (a copy of .env.example). '
    + 'Replace it with the .env file from the QA lead, named exactly .env, then run again.');
  process.exit(2);
}
if (!listing) {
  try {
    const auth = await jwtLogin(org);
    const host = new URL(auth.instanceUrl).hostname;
    if (host !== org.myDomainHost) throw new Error(`the login landed in ${host}, not ${org.label} (${org.myDomainHost}).`);
    const me = await whoAmI(auth);
    if (me.name !== org.automation.displayName) {
      throw new Error(`${me.username} is "${me.name}", not "${org.automation.displayName}". `
        + `Set ${org.automation.usernameEnv} in .env to the automation user.`);
    }
    runAs = `${me.name} (${me.username})`;
  } catch (err) {
    console.error(`Stopped before running: ${err instanceof Error ? err.message : err}`);
    process.exit(2);
  }
}

const hasProject = argv.some((a) => a === '--project' || a.startsWith('--project='));
const projects = hasProject ? [] : suite.projects.map((p) => `--project=${p}`);
const cli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');
if (!existsSync(cli)) {
  console.error('Packages are not installed. Run "npm ci" (or run-tests.cmd / run-tests.sh, which does it) first.');
  process.exit(2);
}

// One results folder per run, so a report never mixes in earlier runs. --list writes no results.
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
const allureDir = process.env.ALLURE_RESULTS_DIR || `allure-results-${suite.prefix}-${key}-${stamp}`;
const reporter = listing ? ['--reporter=list'] : [];

console.log(`UEP Summit ${suite.label} → ${org.label} (${org.engageUrl}) as ${runAs}`);
if (!listing) console.log(`Allure results → ${allureDir}`);
const run = spawnSync(process.execPath, [cli, 'test', ...projects, ...reporter, ...argv], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TEST_ORG: key, TEST_ENV: key, ALLURE_RESULTS_DIR: allureDir, UEP_REPO_ROOT: root },
});
const status = run.status ?? 1;

// After the run (passed or failed): build the Allure report into its own folder and open it in the browser.
// A run that ran no tests (e.g. a filter matched nothing) gets no report, so an empty one is never opened.
const hasResults = existsSync(allureDir) && readdirSync(allureDir).some((f) => f.endsWith('-result.json'));
if (!listing && !hasResults) console.log(`No test results in ${allureDir}: no Allure report built.`);
if (!listing && hasResults) {
  const allure = path.join(root, 'node_modules', 'allure', 'cli.js');
  const reportDir = process.env.ALLURE_REPORT_DIR || allureDir.replace(/^allure-results/, 'allure-report');
  // Single-file report (common/allurerc.mjs): one index.html that opens from disk, no server to keep running.
  const generated = spawnSync(process.execPath, [
    allure, 'generate', allureDir, '-o', reportDir, '-c', path.join(root, 'common', 'allurerc.mjs'),
    '--name', `UEP Summit ${suite.label} - ${org.label}`,
  ], { cwd: root, stdio: 'inherit' });
  const indexHtml = path.resolve(root, reportDir, 'index.html');
  if (generated.status !== 0 || !existsSync(indexHtml)) {
    console.error(`Allure report was not generated (exit ${generated.status}). Results are in ${allureDir}.`);
  } else {
    console.log(`Allure report → ${indexHtml}`);
    const open = (process.env.OPEN_REPORT ?? process.env.R6_OPEN_REPORT) !== '0' && !process.env.CI;
    if (open) {
      console.log('Opening the Allure report in your default browser.');
      openInBrowser(indexHtml);
    }
  }
}
process.exit(status);

/** Opens a local file in the default browser (Windows, macOS, Linux) without waiting for the browser. */
function openInBrowser(file) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', `"${file}"`]]
    : process.platform === 'darwin' ? ['open', [file]]
      : ['xdg-open', [file]];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32' });
  child.on('error', () => console.log(`Could not open a browser: open ${file} yourself.`));
  child.unref();
}
