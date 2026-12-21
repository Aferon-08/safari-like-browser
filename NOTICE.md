# Lume 2.4.1

Lume is an independent browser. Mozilla does not distribute or endorse this modified application. Firefox and the Firefox logos are trademarks of the Mozilla Foundation.

Lume uses the Firefox 162.0.1 desktop runtime and modifies its browser front end. Mozilla source files and modifications to those files are provided under the Mozilla Public License 2.0 (MPL-2.0.txt). For third-party notices see about:license in the browser.

* Corresponding Mozilla source code, version 162.0.1, changeset fdd738b6e67272b321ff9d63b5fe032badd32d90, is available at https://archive.mozilla.org/pub/firefox/releases/162.0.1/source/firefox-162.0.1.source.tar.xz
* Lume modifications and build instructions are available at https://github.com/Aferon-08/safari-like-browser/tree/v2.4.1 . scripts/firefox.py applies the browser.xhtml, ClickHandlerChild.sys.mjs, ClickHandlerParent.sys.mjs, AboutReaderChild.sys.mjs, fullPageTranslationsPanel.js, preferences.xhtml, DefaultBrowserHelper.mjs, branding and preference modifications. scripts/brand.cjs repackages the Windows launcher with Lume-specific icon and version resources as engine/Lume.exe. The modified executable is unsigned. Native Gecko libraries are supplied unmodified. See gecko/ for the browser window integration, app/ for the user interface and launcher/ for the Windows entry point.
* Lucide icons are included under the license in lucide-LICENSE.txt.
