ChromeUtils.registerWindowActor("LumePreview", {
  child: {
    esModuleURI: "resource:///actors/LumePreviewChild.sys.mjs",
    events: { click: { capture: true, mozSystemGroup: true } },
  },
  matches: ["https://*/*", "http://*/*"],
  messageManagerGroups: ["browsers"],
  safeForUntrustedWebProcess: true,
});
