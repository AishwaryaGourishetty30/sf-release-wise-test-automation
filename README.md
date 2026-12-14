# UEP Summit Events: Automated Tests

This project checks the **UEP Summit Events** app (Salesforce and the Engage registration site) for you. You type one command, and the computer opens a browser and works through the app like a tester would. At the end you get a report that shows what passed and what failed.

**You don't need to know programming or test automation to use it.** Follow the steps below in order.

---

## What the tests do

When you start a run, the tests:

1. Log in to Salesforce with a shared **test automation user** called "CRM Test Automation". Your own login isn't used, and you won't get a password or MFA prompt.
2. Create **temporary test records**, such as test events (their names start with `QAR6A`), test people and registrations.
3. Check that the features of each release work: fields, pages, rules and guest registration on the Engage site.
4. **Delete all the test records** they created, so the org stays clean.
5. Open a **report** in your web browser with the results.

The tests run in a **test (sandbox) org**, never in production: **UEPTest** (`ueptest`) or **SPTest** (`sptest`).

---

## One-time setup

You only do this once on each computer.

### Step 1: Install Node.js

Node.js is the free program that runs the tests.

1. Go to **https://nodejs.org**.
2. Download the version marked **LTS** (it must be **22.18 or newer**).
3. Run the installer and click **Next** through it, keeping the default options.
4. **Restart VS Code** or any open terminal windows afterwards.

To check it worked, open a terminal (see [How to open a terminal](#how-to-open-a-terminal)) and type:

```
node --version
```

You should see something like `v22.18.0` or higher.

### Step 2: Get the project onto your computer

**Option A: with Git** (if Git is installed):

```
git clone https://github.com/AishwaryaGourishetty30/sf-release-wise-test-automation.git
```

**Option B: without Git:** open the repository on GitHub, click the green **Code** button, choose **Download ZIP**, and unzip it to a folder such as `C:\UEP_Tests`.

### Step 3: Add the two secret files (ask the QA lead)

For security, the login details are **not stored on GitHub**. Ask the **QA lead** for two files:

| File | What it is |
|------|------------|
| `.env` | The settings file |
| `server.key` | The login key |

1. Put **both** files straight into the main project folder, next to `README.md` and `run-tests.cmd`. Not in a subfolder.
2. Check the names are exactly `.env` and `server.key`. Downloads often rename them (`.env.txt`, `env`, `.env (1)`, `server.key.txt`). To see the full names in File Explorer, turn on **View → Show → File name extensions** and **Hidden items**.
3. If either file is already in the folder, replace it.

When you're done, the project folder should contain:

```
.env
server.key
README.md
run-tests.cmd
...
```

> **Keep these two files private.** Don't email them, post them in chat channels, or upload them to GitHub. The project is set up so Git ignores them.

That's the end of setup.

---

## Running the tests

### How to open a terminal

- **In VS Code:** open the project folder (**File → Open Folder**), then use the menu **Terminal → New Terminal**. The terminal opens in the project folder.
- **In Windows:** open the project folder in File Explorer, click the address bar, type `cmd` and press **Enter**.

### Run the command

Type one of the commands below and press **Enter**.

> **Tip:** in a VS Code or PowerShell terminal (the prompt starts with `PS`), put `.\` in front, for example `.\run-tests.cmd`. In a plain Command Prompt you can leave `.\` out.

| What you want to test | Command |
|-----------------------|---------|
| **Everything** (R.6.0 + R.6.1) in UEPTest | `.\run-tests.cmd all ueptest` |
| Only **R.6.1** in UEPTest | `.\run-tests.cmd r6.1 ueptest` |
| Only **R.6.0** in UEPTest | `.\run-tests.cmd r6 ueptest` |
| R.6.1 in **SPTest** | `.\run-tests.cmd r6.1 sptest` |
| Only R.6.1 visibility (UEP-1236, UEP-2894) | `.\run-tests.cmd r6.1-visibility ueptest` |
| Only R.6.1 donations (UEP-2115) | `.\run-tests.cmd uep-2115 ueptest` |
| Only R.6.1 bug fixes (UEP-1579, UEP-2538, UEP-2665) | `.\run-tests.cmd r6.1-bugs ueptest` |

**To watch the browser while it tests,** add `--headed` at the end:

```
.\run-tests.cmd r6.1 ueptest --headed
```

**To run just one test case,** add `--grep` and the test case ID:

```
.\run-tests.cmd r6.1 ueptest --grep "UEP-2538-TC-003"
```

**On a Mac or Linux,** use `./run-tests.sh` instead of `.\run-tests.cmd`, with the same words after it.

### What you'll see

- **The first time**, it downloads what it needs (a few minutes, needs internet). Later runs start straight away.
- Test names scroll by in the terminal: a ✓ means passed and a ✘ means failed.
- **Don't close the terminal or use the test browser while it's running.**
- When it finishes, **the report opens in your browser by itself**. You don't need to press anything.

---

## Reading the report

The report is a web page. It's also saved in the project folder as `allure-report-<suite>-<org>-<date-time>\index.html`, so you can open it again later or share it.

| Colour | Meaning |
|--------|---------|
| 🟢 Green: **Passed** | The feature works as expected |
| 🔴 Red: **Failed** | The app didn't behave as expected. This might be a bug, so look at the details |
| 🟡 Yellow: **Broken** | The test itself hit a problem, such as a slow page or timeout. Try running it again |
| ⚪ Grey: **Skipped** | The test didn't run, usually because a setting is missing |

Click any test to see its steps. Failed tests include a **screenshot**, and sometimes a **video**, of the moment they failed.

**If something fails:** run that test again on its own (use `--grep`, see above). If it fails again, share the report folder with the QA lead or attach it to the Jira ticket.

---

## Common problems and fixes

| What you see | What to do |
|--------------|------------|
| `Node.js is not installed` or `'node' is not recognized` | Do [Step 1](#step-1-install-nodejs), then **close and reopen** the terminal |
| `Node.js 22.18 or newer is needed` | Install the latest **LTS** from nodejs.org, then reopen the terminal |
| `No .env settings file in this folder` | Put the `.env` file from the QA lead in the project folder ([Step 3](#step-3-add-the-two-secret-files-ask-the-qa-lead)) |
| `the .env in this folder is still the blank template` | The `.env` in the folder isn't the one from the QA lead. Replace it ([Step 3](#step-3-add-the-two-secret-files-ask-the-qa-lead)) |
| `No login key` or `no private key` | `server.key` is missing, in a subfolder, or has another name. Put it next to `run-tests.cmd`, named exactly `server.key` ([Step 3](#step-3-add-the-two-secret-files-ask-the-qa-lead)) |
| `run-tests.cmd is not recognized` | Put `.\` in front: `.\run-tests.cmd ...`. Also check the terminal is in the project folder |
| `Stopped before running: ...` | The login failed. The message gives the reason. The key may have changed, so ask the QA lead for a new `.env` and `server.key` |
| `Unknown suite or org` | Check the spelling. Suites: `all`, `r6`, `r6.1`, `r6.1-visibility`, `uep-2115`, `r6.1-bugs`. Orgs: `ueptest`, `sptest` |
| A test fails once but passes when you run it again | The sandbox was slow. This happens sometimes and isn't a bug |

---

## Optional settings

These go in the `.env` file. Add the line, save the file, and run again.

| Line to add | What it does |
|-------------|--------------|
| `OPEN_REPORT=0` | Don't open the report automatically (it's still saved) |
| `KEEP_TEST_DATA=1` | Keep the test records in Salesforce after the run, so you can look at them |
| `TEST_ENV=sptest` (change the existing `TEST_ENV` line) | Make SPTest the default org when you don't type one |

---

## What's tested in each release

| Release | Jira stories |
|---------|--------------|
| **R.6.0** | UEP-2396, UEP-2807, UEP-2808 (fee payment link, paid fee lock) · UEP-1305, UEP-1308, UEP-1309, UEP-2705 (custom questions) · UEP-218, UEP-2820, UEP-2821, UEP-2840, UEP-2853, UEP-2869 |
| **R.6.1** | UEP-1236, UEP-2894 (visibility control) · UEP-2115 (donations / BBEC Export 4) · UEP-1579, UEP-2538, UEP-2665 (bug fixes) |

The **manual test cases** (Excel files) for each story are in the `test-cases` folder of each release.

---

## What's in this folder

```
UEP_Summit_R.6.0/
   automated-tests/   The R.6.0 automated tests
   test-cases/        R.6.0 test cases (Excel)
UEP_Summit_R.6.1/
   automated-tests/   The R.6.1 automated tests
   test-cases/        R.6.1 test cases (Excel)
common/               Shared login, Salesforce API helper and the test runner
common/pages/         Shared page helpers used by both releases
run-tests.cmd         Start the tests on Windows
run-tests.sh          Start the tests on Mac / Linux
.env.example          Settings template (the real .env and server.key come from the QA lead)
```

---

## For automation engineers

- Built with **Playwright** (TypeScript) and **Allure** reports. Login is the OAuth JWT bearer flow (`common/sf-auth.ts`, `common/org-session.ts`). Org definitions are in `common/orgs.ts`.
- `run-tests.cmd` / `run-tests.sh` check the prerequisites, then call `node common/run.mjs <suite> <org> [playwright options]`.
- npm scripts: `npm run test:r6`, `npm run test:r6.1:ueptest`, `npm run test:all-releases`, `npm run typecheck`, `npm run report`.
- More detail on each suite: [R.6.0 README](UEP_Summit_R.6.0/automated-tests/README.md) · [R.6.1 README](UEP_Summit_R.6.1/automated-tests/README.md)

---

## Glossary

| Word | Meaning |
|------|---------|
| **Terminal** | A window where you type commands instead of clicking |
| **Org / sandbox** | A copy of Salesforce used for testing (UEPTest, SPTest) |
| **Suite** | A group of tests, such as all R.6.1 tests |
| **Headed** | The browser is visible while the tests run |
| **Report** | The web page with the results, which opens after each run |
| **QA lead** | The person who gives you the `.env` and `server.key` files and answers questions |
