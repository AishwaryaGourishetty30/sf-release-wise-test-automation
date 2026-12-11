// R.6.1 entry point. The runner is common to every release: common/run.mjs.
//   node UEP_Summit_R.6.1/automated-tests/run.mjs [ueptest|sptest] [playwright options]   (suite r6.1 by default)
process.env.UEP_DEFAULT_SUITE ||= 'r6.1';
await import('../../common/run.mjs');
