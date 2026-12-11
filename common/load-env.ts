/**
 * Loads the repo's .env and sets UEP_REPO_ROOT, whatever folder Playwright is started from. Import it first in
 * playwright.config.ts: org selection (common/orgs.ts) reads TEST_ENV when it loads. Values already in the environment
 * win over .env (CI secrets, the runner's TEST_ORG).
 */
import path from 'node:path';
import dotenv from 'dotenv';

process.env.UEP_REPO_ROOT ??= path.resolve(__dirname, '..');
dotenv.config({ path: path.join(process.env.UEP_REPO_ROOT, '.env') });
