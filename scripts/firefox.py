"""Package the Lume frontend as part of the Firefox desktop browser."""

import io
import json
import re
import shutil
import struct
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
NATIVE = ROOT / "gecko"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
BASE = "chrome/browser/content/browser/"


def archive(path):
    data = path.read_bytes()
    # Mozilla optimizes startup by putting the ZIP directory first.
    if data[4:8] == b"PK\x01\x02":
        length, start = struct.unpack_from("<II", data, len(data) - 10)
        assert start == 4 and data[-22:-18] == b"PK\x05\x06"
        data = (
            data[:-22]
            + data[4 : 4 + length]
            + data[-22:-6]
            + struct.pack("<I", len(data) - 22)
            + data[-2:]
        )
    return zipfile.ZipFile(io.BytesIO(data))


def prepare(source, out, dev=False):
    if not out.exists() or (source / "firefox.exe").exists():
        shutil.copytree(source, out, dirs_exist_ok=True)
    br = out / "browser"
    icons = br / "chrome/icons/default"
    icons.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(APP / "assets/logo.ico", icons / "main-window.ico")
    for default in icons.glob("default*.png"):
        shutil.copyfile(APP / "assets/logo.png", default)
    ini = (
        (source / "application.ini")
        .read_text()
        .replace("Name=Firefox", "Name=Lume")
        .replace("RemotingName=firefox", "RemotingName=lume")
        .replace("Vendor=Mozilla", "Vendor=Lume")
        .replace("EnableProfileMigrator=1", "EnableProfileMigrator=0")
        .replace("Enabled=1", "Enabled=0")
    )
    (br / "application.ini").write_text(ini)
    # Only Lume restores windows from the profile. Firefox can otherwise
    # append its own copies of recently loaded tabs, even after a one-off
    # restart. Lock at default-pref load time, before SessionStartup runs.
    session_prefs = {
        "browser.startup.page": 0,
        "browser.sessionstore.resume_from_crash": False,
        "browser.sessionstore.resume_session_once": False,
    }
    settings = {
        # Gecko's Cocoa renderer draws rounded, contrast-aware thumbs.
        # Overlay only while scrolling, without reserving a strip of the page.
        "widget.non-native-theme.scrollbar.style": 1,
        "ui.useOverlayScrollbars": 1,
        "ui.scrollbarDisplayOnMouseMove": 0,
        "ui.scrollbarFadeBeginDelay": 740,
        "ui.scrollbarFadeDuration": 300,
        "browser.preonboarding.enabled": False,
        "datareporting.policy.dataSubmissionEnabled": False,
        "termsofuse.bypassNotification": True,
        "browser.shell.checkDefaultBrowser": False,
        # Use the installed Lume shortcut for all windows. Firefox's jump
        # list tasks would run the engine without the launcher and profile.
        "browser.privateWindowSeparation.enabled": False,
        "browser.taskbar.lists.enabled": False,
        "browser.lume.preview": True,
        "browser.download.panel.shown": True,
        "browser.download.alwaysOpenPanel": False,
        "browser.aboutwelcome.enabled": False,
        "browser.startup.homepage": "about:blank",
        "browser.startup.homepage_override.mstone": "ignore",
        "browser.startup.blankWindow": False,
        "browser.startup.preXulSkeletonUI": False,
        "browser.newtabpage.enabled": False,
        "browser.link.open_newwindow.restriction": 0,
        "browser.tabs.warnOnClose": False,
        "browser.tabs.closeWindowWithLastTab": False,
        "browser.tabs.inTitlebar": 1,
        "browser.profiles.enabled": False,
        "browser.tabs.groups.enabled": False,
        "browser.toolbars.bookmarks.visibility": "never",
        "browser.bookmarks.restore_default_bookmarks": False,
        "browser.messaging-system.whatsNewPanel.enabled": False,
        "browser.privatebrowsing.vpnpromourl": "",
        "browser.startup.homepage_override.buildID": "ignore",
        "startup.homepage_welcome_url": "",
        "startup.homepage_welcome_url.additional": "",
        "startup.homepage_override_url": "",
        "browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons": False,
        "browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features": False,
        "toolkit.telemetry.enabled": False,
        "datareporting.healthreport.uploadEnabled": False,
        "browser.ssb.enabled": False,
        "browser.warnOnQuitShortcut": False,
        "browser.tabs.warnOnCloseOtherTabs": False,
        "sidebar.revamp": False,
        "sidebar.verticalTabs": False,
    }
    if dev:
        settings.update(
            {
                "toolkit.startup.max_resumed_crashes": -1,
                "browser.dom.window.dump.enabled": True,
                "devtools.console.stdout.content": True,
                "devtools.console.stdout.chrome": True,
            }
        )
    (out / "distribution").mkdir(exist_ok=True)
    (out / "distribution/policies.json").write_text(
        json.dumps(
            {
                "policies": {
                    "DisableAppUpdate": True,
                    "DisableTelemetry": True,
                    "DisableDefaultBrowserAgent": True,
                    "DontCheckDefaultBrowser": True,
                    "OverrideFirstRunPage": "",
                    "OverridePostUpdatePage": "",
                }
            }
        )
    )
    with (
        archive(source / "browser/omni.ja") as old,
        zipfile.ZipFile(br / "omni.ja", "w") as new,
    ):
        for name in old.namelist():
            content = old.read(name)
            if re.fullmatch(
                r"chrome/browser/content/branding/(icon\d+|about-logo.*)\.png", name
            ):
                content = (APP / "assets/logo.png").read_bytes()
            if name == "chrome/browser/content/branding/about-logo.svg":
                content = (APP / "assets/logo.svg").read_bytes()
            if name == "actors/ClickHandlerChild.sys.mjs":
                marker = b"isFromMiddleMousePasteHandler = false) {"
                assert content.count(marker) == 1
                content = content.replace(marker, b"isFromMiddleMousePasteHandler = false, anchor = null) {")
                marker = b'      json.href = href;'
                assert content.count(marker) == 1
                content = content.replace(marker, marker + b"""
      if (anchor) {
        event.preventDefault();
        json.lumeLink = anchor;
      }
""")
                new.writestr("actors/LumePreviewChild.sys.mjs", (NATIVE / "preview-click.sys.mjs").read_bytes())
            if name == "actors/ClickHandlerParent.sys.mjs":
                # Keep native principal, container, referrer and security policy.
                marker = b'    if (where == "current") {'
                assert content.count(marker) == 1
                content = content.replace(marker, b"""
    if (data.lumeLink) where = "tab";
""" + marker)
                marker = b'    window.openLinkIn(data.href, where, params);'
                assert content.count(marker) == 1
                content = content.replace(marker, b"""
    if (data.lumeLink && this.browsingContext === this.browsingContext.top &&
        this.browsingContext.currentWindowGlobal === this.manager &&
        window.lumePreviewLink?.(browser, data.href, data.lumeLink, params)) return;
""" + marker)
            if name == BASE + "translations/fullPageTranslationsPanel.js":
                marker = b"PanelMultiView.openPopup(panel, target, {"
                assert content.count(marker) == 1
                content = content.replace(
                    marker,
                    b'PanelMultiView.openPopup(panel, document.getElementById("lume-panel-anchor") || target, {',
                )
            if name == BASE + "preferences/DefaultBrowserHelper.mjs":
                # Windows registration belongs to the Lume launcher, not the
                # internal Gecko executable. Lume has its own settings action.
                marker = b"get canCheck() {"
                assert marker in content
                content = content.replace(
                    marker,
                    b"get canCheck() { if (Services.appinfo.name === 'Lume') return false;",
                )
            if name == BASE + "preferences/preferences.xhtml":
                assert b"</head>" in content
                content = content.replace(
                    b"</head>",
                    b'<link rel="stylesheet" href="chrome://browser/content/lume/preferences.css"/></head>',
                )
            if name == BASE + "browser.xhtml":
                assert b"</head>" in content
                content = content.replace(
                    b"</head>",
                    b'<link rel="stylesheet" href="chrome://browser/content/lume/peek.css"/>'
                    b'<link rel="stylesheet" href="chrome://browser/content/lume/popups.css"/></head>',
                )
                assert b"</html:body>" in content
                content = content.replace(
                    b"</html:body>",
                    b'<html:script src="chrome://browser/content/lume/liquid.js"></html:script>\n'
                    b'<html:script src="chrome://browser/content/lume/peek.js"></html:script>\n'
                    b'<html:script src="chrome://browser/content/lume/host.js"></html:script>\n</html:body>',
                )
            if name.endswith(("/branding/brand.ftl", "/branding/brand.properties")):
                content = re.sub(
                    rb"(?m)(^[-\w]+ *= *)(Mozilla Firefox|Firefox|Mozilla) *$",
                    rb"\g<1>Lume",
                    content,
                )
            if name == "defaults/preferences/firefox.js":
                content += (
                    "".join(
                        "\npref(" + json.dumps(k) + "," + json.dumps(v) + ");"
                        for k, v in settings.items()
                    )
                    + "".join(
                        f"\npref({json.dumps(k)},{json.dumps(v)},locked);"
                        for k, v in session_prefs.items()
                    )
                    + "\n"
                ).encode()
            if name == "actors/AboutReaderChild.sys.mjs":
                marker = b'case "Reader:ToggleReaderMode":'
                assert marker in content
                content = content.replace(
                    marker,
                    b"""case "Lume:Article": {
          const a=await lazy.ReaderMode.parseDocument(this.document);
          if(!a)return null;
          return {title:a.title,by:a.byline,text:a.textContent?.slice(0,800000)};
        }
        """
                    + marker,
                )
            new.writestr(name, content)
        for filename in [
            "index.html",
            "liquid.js",
            "browser.js",
            "updates.js",
            "downloads.js",
            "downloads.css",
            "sidebar.js",
            "workspaces.js",
            "settings.js",
            "edges.js",
            "pages.js",
            "glass.js",
            "style.css",
            "sidebar.css",
            "settings.css",
            "vendor/icons.js",
        ] + ["assets/" + p.name for p in (APP / "assets").iterdir()]:
            new.writestr(BASE + "lume/" + filename, (APP / filename).read_bytes())
        for f in [*NATIVE.glob("*.js"), *NATIVE.glob("*.mjs"), *NATIVE.glob("*.css")]:
            if f.name == "preview-click.sys.mjs":
                continue
            js = f.read_text().replace("@LUME_VERSION@", VERSION)
            new.writestr(BASE + "lume/" + f.name, js.encode())


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), Path(sys.argv[2]), "--dev" in sys.argv)
