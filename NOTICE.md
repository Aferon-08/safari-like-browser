# Lume 2.5.0

Lume is an independent browser. Mozilla does not distribute or endorse this modified application. Firefox and the Firefox logos are trademarks of the Mozilla Foundation.

## Lume source code

The original source code of Lume, including its interface, Gecko integration, Windows launcher, installer, build scripts and tests, is licensed under the Mozilla Public License 2.0 (SPDX identifier MPL-2.0). The full text is in [LICENSE](LICENSE) in the repository and MPL-2.0.txt in Windows distributions.

This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at https://mozilla.org/MPL/2.0/.

## Lume name and logo

The name and logo identify the Lume project. Section 2.3 of the MPL addresses trademarks and logos. The logo artwork (app/assets/logo.svg, logo.png and logo.ico) is separate from the source code license.

* You may use the name and unaltered logo to identify Lume in documentation, reviews, screenshots and links to the project.
* You may keep the branding when sharing unmodified official releases, mirroring the source, contributing to Lume or building it for personal use. Identify independent distribution channels accurately.
* When distributing a modified browser, use a distinct product name and icon unless you have permission from the rights holder to use Lume branding. You may describe the browser as “based on Lume”. Do not imply official endorsement or present a modified build as an official release.

These branding guidelines leave the rights granted by the MPL, legally permitted uses and required notices intact.

## Third-party components

Third-party code, photographs and site icons retain their respective terms. See the [asset credits](docs/build.md#материалы) for details.

Lume uses the Firefox 162.0.1 desktop runtime and modifies its browser front end. Mozilla source files and modifications to those files are provided under the Mozilla Public License 2.0 (MPL-2.0.txt). For third-party notices see about:license in the browser.

* Corresponding Mozilla source code, version 162.0.1, changeset fdd738b6e67272b321ff9d63b5fe032badd32d90, is available at https://archive.mozilla.org/pub/firefox/releases/162.0.1/source/firefox-162.0.1.source.tar.xz
* Lume modifications and build instructions are available at https://github.com/Aferon-08/safari-like-browser/tree/v2.5.0 . scripts/firefox.py applies the browser.xhtml, ClickHandlerChild.sys.mjs, ClickHandlerParent.sys.mjs, AboutReaderChild.sys.mjs, fullPageTranslationsPanel.js, preferences.xhtml, DefaultBrowserHelper.mjs, branding and preference modifications. scripts/brand.cjs repackages the Windows launcher with Lume-specific icon and version resources as engine/Lume.exe. The modified executable is unsigned. Native Gecko libraries are supplied unmodified. See gecko/ for the browser window integration, app/ for the user interface and launcher/ for the Windows entry point.
* Lucide icons are included under the license in lucide-LICENSE.txt.
