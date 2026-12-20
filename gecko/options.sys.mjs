// Only these boolean options cross the sandbox boundary. Read them from
// Gecko, so the advanced view and the conventional settings never diverge.
const options = new Map(
  Object.entries({
    translate: "browser.translations.automaticallyPopup",
    rememberPasswords: "signon.rememberSignons",
    fillPasswords: "signon.autofillForms",
    generatePasswords: "signon.generation.enabled",
    passwordAlerts: "signon.management.page.breach-alerts.enabled",
    askFolder: "browser.download.useDownloadDir",
    askNewTypes: "browser.download.always_ask_before_handling_new_types",
    smooth: "general.smoothScroll",
    textZoom: "browser.zoom.full",
    searchOnType: "accessibility.typeaheadfind",
    httpsOnly: "dom.security.https_only_mode",
    httpsPrivate: "dom.security.https_only_mode_pbm",
    linkBackground: "browser.tabs.loadInBackground",
  }),
);
const inverted = new Set(["askFolder", "textZoom"]);
export function allOptions() {
  const state = {};
  for (const [key, pref] of options) {
    if (Services.prefs.getPrefType(pref) !== Services.prefs.PREF_BOOL) continue;
    state[key] = {
      checked: Services.prefs.getBoolPref(pref) !== inverted.has(key),
      locked: Services.prefs.prefIsLocked(pref),
    };
  }
  return state;
}
export function setOption(key, value) {
  const pref = options.get(key);
  if (
    !pref ||
    typeof value !== "boolean" ||
    Services.prefs.prefIsLocked(pref) ||
    Services.prefs.getPrefType(pref) !== Services.prefs.PREF_BOOL
  )
    throw Error("Unavailable preference");
  Services.prefs.setBoolPref(pref, value !== inverted.has(key));
  return allOptions();
}

const pages = new Map(
  Object.entries({
    all: "about:preferences",
    languages: "about:preferences#languages",
    autofill: "about:preferences#passwordsAutofill",
    passwords: "about:logins",
    downloads: "about:preferences#downloads",
    permissions: "about:preferences#permissionsData",
    privacy: "about:preferences#privacy",
    accessibility: "about:preferences#accessibility",
    addons: "about:addons",
    sync: "about:preferences#sync",
    licenses: "about:license",
  }),
);
export function internalPage(key) {
  return pages.get(key);
}
