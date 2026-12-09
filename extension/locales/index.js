// The interface languages, in the order the language picker lists them: the
// one list to change when a language is added (next to its <code>.js file).
// Pages (popup.html, the test fixtures) load only this file, which loads the
// others before the next script runs. Content scripts can't load files
// themselves, so manifest.json lists the same files; i18n.spec.js checks that
// both lists match the files here.
(function () {
  const CODES = ["pt", "en", "ja", "es", "sv", "zh"];
  const base = document.currentScript.src;
  for (const code of CODES) {
    document.write(`<script src="${new URL(code + ".js", base)}"></scr` + "ipt>");
  }
})();
