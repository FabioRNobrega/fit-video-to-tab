// @ts-check
// Stands in for the chrome.* APIs that settings.js and popup.js use, so they
// run as plain page scripts. window.__store holds what was saved;
// window.__changeSettings(patch) acts like a change made in another page.
// The interface language starts as English; pass { uiLanguage: null } in
// settings for a first run.
async function stubChrome(page, { settings = {}, tabUrl = "https://www.example.com/" } = {}) {
  await page.addInitScript(
    ({ settings, tabUrl }) => {
      const listeners = [];
      const store = (window.__store = { settings: { uiLanguage: "en", ...settings } });
      const set = async (items) => {
        Object.assign(store, items);
        listeners.forEach((fn) => fn({ settings: { newValue: store.settings } }, "local"));
      };
      window.__changeSettings = (patch) => set({ settings: { ...store.settings, ...patch } });
      window.chrome = {
        storage: {
          local: { get: async () => ({ ...store }), set },
          onChanged: { addListener: (fn) => listeners.push(fn) },
        },
        tabs: { query: async () => [{ url: tabUrl }] },
        runtime: {
          getManifest: () => ({ version: "9.9.9" }),
          getURL: (file) => "/extension/" + file,
        },
      };
    },
    { settings, tabUrl }
  );
}

module.exports = { stubChrome };
