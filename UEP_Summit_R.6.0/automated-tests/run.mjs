// R.6.0 entry point, kept for existing commands. The runner is common to every release: common/run.mjs.
//   node UEP_Summit_R.6.0/automated-tests/run.mjs [ueptest|sptest] [playwright options]   (suite r6 by default)
process.env.UEP_DEFAULT_SUITE ||= 'r6';
await import('../../common/run.mjs');
