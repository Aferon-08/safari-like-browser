<div align="center">

<img src="../app/assets/logo.png" width="100" height="100" alt="Lume logo">

# Lume

**A Windows browser with vertical tabs, workspaces and Safari-inspired glass panels.**

[Windows installer](https://github.com/Aferon-08/safari-like-browser/releases/latest/download/Lume-Setup-x64.exe) · [ZIP archive](https://github.com/Aferon-08/safari-like-browser/releases/latest/download/Lume-Windows-x64.zip) · [All releases](https://github.com/Aferon-08/safari-like-browser/releases) · [Русский](../README.md)

</div>

![Lume in dark and light mode with a travel journal, a start page and a grid of tab previews](media/lume.jpg)

Lume runs on **Windows 10 and 11 x64**. The browser interface is in Russian. The Firefox desktop runtime and Gecko engine are included.

## Find the page you remember

- **Vertical tabs** show the last view of each page. Choose one, two or three columns, or collapse the sidebar to icons.
- **Workspaces** keep their own tabs, pins and active page. Bookmarks, history and sign-ins are shared within a profile.
- **Pinned pages** remember their original address. Follow a link and click the yellow arrow to return to the page you pinned.
- **Glass panels** pick up colors from the visible edges of the page as you scroll. You can turn off tinting or highlights independently.

## Preview a link

Hold <kbd>Shift</kbd> and click a link to explore the destination over the current page. Press <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to move the preview into a new tab without reloading it, or <kbd>Esc</kbd> to close it. Previews use your current profile and sign-ins.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="media/preview.png">
    <img src="media/preview.webp" width="680" alt="A route opens over a travel journal, then expands into a new tab in the sidebar">
  </picture>
</p>

## Install and update

1. Download `Lume-Setup-x64.exe` and `SHA256SUMS.txt` from the [latest release](https://github.com/Aferon-08/safari-like-browser/releases/latest).
2. The installer is unsigned and Windows may show a warning. Run `Get-FileHash .\Lume-Setup-x64.exe -Algorithm SHA256` in PowerShell. Check that the result matches the installer entry in `SHA256SUMS.txt`.
3. If the values match, close all Lume windows and run the installer. No administrator privileges are required.

Lume offers updates by default. To install them automatically at startup, open **Настройки → О браузере** (Settings → About) and enable **Обновлять автоматически при запуске**.

To run without installing, extract the entire ZIP and launch `Lume.exe`. The ZIP edition links to new releases for manual updates. Both editions store profiles in `%APPDATA%\Lume`.

[User guide in Russian](guide.md) · [Report an issue](https://github.com/Aferon-08/safari-like-browser/issues/new) · [Build instructions in Russian](build.md) · [Third-party notices](../NOTICE.md)

## License

Lume source code is available under the [Mozilla Public License 2.0](../LICENSE). See the [name and logo guidelines](../NOTICE.md#lume-name-and-logo) for branding a fork.

<sub>Lume is an independent project. Apple and Mozilla do not distribute this browser.</sub>
