// Creates one long-lived R.6.0 fixture event in the chosen org, using that org's profile in test-data.ts
// (CLI alias + template event). WRITES TO THE ORG: run it only when the fixture is missing there.
//
// Usage (from the repo root):
//   node UEP_Summit_R.6.0/automated-tests/create-fixtures.mjs <ueptest|sptest> questions          → questionsEventId + questionsInstanceId
//   node UEP_Summit_R.6.0/automated-tests/create-fixtures.mjs <ueptest|sptest> multilevel         → multiLevelEventId
//   node UEP_Summit_R.6.0/automated-tests/create-fixtures.mjs <ueptest|sptest> free <YYYY-MM-DD>  → freeEventInstanceId
//   node UEP_Summit_R.6.0/automated-tests/create-fixtures.mjs <ueptest|sptest> checkout <YYYY-MM-DD>  → dtsInstanceId + dtsTickets
//     (only for an org without a Digital Transformation Summit-style instance; clones ticketedTemplateEventId)
// Then paste the printed Ids into that org's `fixtures` in test-data.ts.
import { execSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// test-data.ts is loaded by Node's type stripping; silence only its 'module type not specified' notice.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (warning, ...rest) => (String(warning).includes('Module type of file') ? undefined : emitWarning(warning, ...rest));
const { resolveOrg } = await import('./test-data.ts');

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const SCRIPTS = {
  questions: { file: path.join(here, 'create-questions-event.mjs'), fills: 'questionsEventId (eventId) and questionsInstanceId (instanceId)' },
  multilevel: { file: path.join(root, 'tests', 'uep-1566', 'create-qa-event.mjs'), fills: 'multiLevelEventId (eventId)' },
  free: { file: path.join(root, 'tests', 'uep-210', 'create-qa-event.mjs'), fills: 'freeEventInstanceId (the instance id)' },
  checkout: { file: path.join(here, 'create-checkout-event.mjs'), fills: 'dtsInstanceId (instanceId) and dtsTickets', template: 'ticketedTemplateEventId' },
};

const [orgArg, which, ...rest] = process.argv.slice(2);
if (!orgArg || !SCRIPTS[which]) {
  console.error('Usage: node UEP_Summit_R.6.0/automated-tests/create-fixtures.mjs <ueptest|sptest> <questions|multilevel|free|checkout> [YYYY-MM-DD]');
  process.exit(2);
}
const org = resolveOrg(orgArg);
const templateKey = SCRIPTS[which].template ?? 'basicTemplateEventId';
const template = org.fixtures[templateKey];
if (!template) {
  console.error(`${org.label}: set fixtures.${templateKey} in test-data.ts first (a working Engage event to clone).`);
  process.exit(2);
}

// Never write to an org other than the one named on the command line.
let host;
try {
  const display = JSON.parse(execSync(`sf org display -o ${org.sfOrgAlias} --json`, {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  }));
  host = new URL(display.result.instanceUrl).hostname;
} catch {
  console.error(`Salesforce CLI alias "${org.sfOrgAlias}" is not logged in. Run: sf org login web --alias ${org.sfOrgAlias} --instance-url https://test.salesforce.com`);
  process.exit(1);
}
if (host !== org.myDomainHost) {
  console.error(`Stopped: alias "${org.sfOrgAlias}" points at ${host}, not ${org.label} (${org.myDomainHost}).`);
  process.exit(1);
}

console.log(`Creating the "${which}" fixture in ${org.label} (${host}) from template ${template} ...`);
const run = spawnSync(process.execPath, [SCRIPTS[which].file, ...rest], {
  stdio: 'inherit',
  env: { ...process.env, SF_ORG_ALIAS: org.sfOrgAlias, TEMPLATE_EVENT_ID: template },
});
if (run.status === 0) console.log(`\nNow set ORGS.${org.key}.fixtures.${SCRIPTS[which].fills} in UEP_Summit_R.6.0/automated-tests/test-data.ts.`);
process.exit(run.status ?? 1);
