// Allure 3 settings for the release runner (common/run.mjs): the report is one self-contained index.html, so it opens
// straight from disk in any browser. No report server, nothing to stop with Ctrl+C.
export default {
  plugins: {
    awesome: { options: { singleFile: true, reportLanguage: 'en' } },
  },
};
