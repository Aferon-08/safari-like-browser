<div align="center">

<img src="app/assets/logo.png" width="100" height="100" alt="Логотип Lume">

# Lume

**Браузер для Windows с вертикальными вкладками и панелями в стиле Safari.**

[![Последняя версия][release-badge]][latest] [![Загрузки файлов релизов][downloads-badge]][releases] [![Лицензия MPL-2.0][license-badge]](LICENSE) ![Windows 10 и 11 x64][windows-badge] [![Движок Gecko][gecko-badge]](NOTICE.md)

[![Скачать установщик Lume для Windows x64](docs/media/windows.svg)][setup] [![Скачать ZIP для запуска без установки](docs/media/zip.svg)][zip]

[Установка](#установка) · [Справка](docs/guide.md) · [Версии](CHANGELOG.md) · [English](docs/english.md)

</div>

![Тёмная и светлая темы Lume. Слева открыта страница журнала, справа — стартовая страница с избранным.](docs/media/lume.jpg)

<p align="center"><sub>Lume в тёмной и светлой темах. На боковой панели видны последние снимки открытых страниц.</sub></p>

## Вкладки, которые легко узнать

- **Миниатюры страниц.** Выберите один, два или три столбца. Когда нужно больше места для сайта, сверните панель до значков.
- **Рабочие пространства.** Оставьте маршруты в «Путешествиях» и переключитесь на работу. В каждом пространстве Lume запоминает вкладки, закрепления и последнюю открытую страницу.
- **Возврат к закреплённой странице.** Открыли ролик с закреплённой главной YouTube? Жёлтая стрелка вернёт на главную за один щелчок.
- **Жидкое стекло.** При прокрутке панели подхватывают цвета страницы. В настройках оформления можно выбрать системную тему и отдельно отключить цветное свечение.

## Предпросмотр ссылок

Удерживайте <kbd>Shift</kbd> и щёлкните по ссылке. В предпросмотре можно прокручивать страницу и переходить по ссылкам. Нажмите <kbd>Ctrl</kbd> + <kbd>Enter</kbd>, чтобы развернуть её во вкладку без перезагрузки, или <kbd>Esc</kbd>, чтобы закрыть.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/preview.png">
    <img src="docs/media/preview.webp" width="680" alt="В Lume маршрут открывается поверх журнала о путешествиях, а затем занимает отдельную вкладку в боковой панели">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/Aferon-08/safari-like-browser/releases/download/v2.2.0/Lume-Liquid-Glass.mp4">Стеклянное меню и перевод</a>　·　<a href="https://github.com/Aferon-08/safari-like-browser/releases/download/v2.3.0/Lume-Downloads.mp4">Загрузки</a>　·　<a href="https://github.com/Aferon-08/safari-like-browser/releases/download/v2.5.0/Lume-Update.mp4">Обновления</a> <sub>MP4</sub>
</p>

## Установка

**Windows 10 или 11, x64.** Движок Gecko входит в комплект. Отдельно устанавливать Firefox не требуется.

1. Скачайте [Lume-Setup-x64.exe][setup] и [SHA256SUMS.txt](https://github.com/Aferon-08/safari-like-browser/releases/latest/download/SHA256SUMS.txt).
2. Установщик пока без цифровой подписи, поэтому Windows может показать предупреждение. В PowerShell выполните `Get-FileHash .\Lume-Setup-x64.exe -Algorithm SHA256` и сравните результат со строкой для EXE в файле контрольных сумм.
3. Если значения совпадают, закройте окна Lume и запустите установщик. Права администратора не нужны.

**Без установки.** Распакуйте [ZIP-архив][zip] целиком и запустите `Lume.exe`. Обе версии хранят профили в `%APPDATA%\Lume`.

**Обновления.** В установленной версии откройте «Настройки» → «О браузере» и включите «Обновлять автоматически при запуске». По умолчанию Lume предлагает обновления. Версия из ZIP показывает ссылку на новый выпуск.

## Справка и участие

[Руководство пользователя](https://github.com/Aferon-08/safari-like-browser/blob/main/docs/guide.md) · [Сочетания клавиш](docs/guide.md#сочетания-клавиш) · [Данные и конфиденциальность](docs/guide.md#данные-и-конфиденциальность) · [Сборка и тестирование](docs/build.md)

Нашли ошибку или хотите предложить функцию? [Напишите в Issues](https://github.com/Aferon-08/safari-like-browser/issues/new). Укажите версии Lume и Windows, опишите, как повторить ошибку и что вы ожидали увидеть. Скройте личные данные на скриншотах.

## Лицензия

Исходный код Lume распространяется по [Mozilla Public License 2.0](LICENSE). При распространении сборки сообщите получателям, где получить исходный код файлов под MPL, включая ваши изменения. Этот код должен оставаться доступным на условиях MPL.

Для названия и логотипа действуют [отдельные правила](NOTICE.md#lume-name-and-logo). При распространении изменённого браузера используйте собственные название и значок, если у вас нет разрешения на использование бренда Lume. Можно указать «на основе Lume».

<sub>Lume — независимый проект на основе Firefox. Apple и Mozilla не участвуют в его распространении. [Компоненты и лицензии](NOTICE.md) · [Значки и фотографии](docs/build.md#материалы)</sub>

[release-badge]: https://img.shields.io/github/v/release/Aferon-08/safari-like-browser?label=Release&labelColor=30435e&color=087bf1
[downloads-badge]: https://img.shields.io/github/downloads/Aferon-08/safari-like-browser/total?label=Downloads&labelColor=30435e&color=00878a
[windows-badge]: https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-087bf1?labelColor=30435e
[gecko-badge]: https://img.shields.io/badge/Engine-Gecko-6c61cc?labelColor=30435e
[releases]: https://github.com/Aferon-08/safari-like-browser/releases
[latest]: https://github.com/Aferon-08/safari-like-browser/releases/latest
[setup]: https://github.com/Aferon-08/safari-like-browser/releases/latest/download/Lume-Setup-x64.exe
[zip]: https://github.com/Aferon-08/safari-like-browser/releases/latest/download/Lume-Windows-x64.zip
[license-badge]: https://img.shields.io/badge/License-MPL--2.0-007b71?labelColor=30435e
