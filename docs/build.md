[← Lume](../README.md)　·　[Руководство](guide.md)　·　[История версий](../CHANGELOG.md)

# Сборка и тестирование Lume

## Сборка для Windows x64

Сборка рассчитана на Node.js 24+, npm, Python 3.10+ (команда `python`), Go, curl и NSIS 3 с `makensis` в PATH. На Linux для запуска нужен также tar с поддержкой xz. Скрипт `scripts/runtime.cjs` загружает русскую сборку Firefox 162.0.1 с archive.mozilla.org и проверяет SHA-512 перед распаковкой. Кэш хранится в `dist/cache`.

```sh
npm ci --ignore-scripts
npm run build
npm run installer
```

Сборка создаёт каталог `dist/Lume`, ZIP, установщик и `dist/SHA256SUMS.txt`. Для NSIS с поддержкой `Target amd64-unicode` можно задать `LUME_NATIVE_X64=1`. `launcher/main.go` запускает Gecko с конфигурацией Lume и отдельным профилем. `scripts/firefox.py` подключает `gecko/host.js` к окну браузера и помещает локальный интерфейс в `browser/omni.ja`. Скрипт `scripts/brand.cjs` заменяет значки и сведения о приложении в ресурсах запускаемого процесса Windows. Файл `engine/Lume.exe` не подписан. Библиотеки Gecko остаются исходными. Интерфейс работает в изолированном документе, отдельном от страниц сайтов.

## Проверки

- Команда `go test launcher/releases.go launcher/releases_test.go` проверяет выбор версии и файлов обновления.
- `npm start` запускает окно разработки с профилем в `test-output/dev` на Linux x64 или Windows x64.
- `npm test` на Linux x64 требует отдельного дисплея X11 с оконным менеджером, python-xlib, xwininfo и ImageMagick. Тест вводит команды через XTest. Он проверяет перенос данных, форму на двух локальных источниках, возврат в исходную вкладку, повторный запуск, поиск, внешние ссылки, миниатюры, частное окно, отражение цветов при прокрутке и доступ к полным настройкам. Скриншоты и журналы остаются в `test-output`.
- `tests/windows-install.ps1` предназначен для одноразовой чистой Windows с PowerShell 7 и Python. Запускайте его из каталога с установщиком и ZIP. Тест сверяет файлы, запускает Lume, проверяет открытие страниц, переустановку и удаление.

## Материалы

Lume — независимый проект. Mozilla и Apple не участвуют в его распространении. Сведения об исходном коде Firefox, модификациях и лицензиях см. в [NOTICE.md](../NOTICE.md), [Mozilla Public License 2.0](../LICENSE) и разделе «О браузере». Значки интерфейса предоставлены Lucide. Значки сайтов идентифицируют ссылки и принадлежат соответствующим правообладателям. Локальные миниатюры загружены через Google S2. Фотографии используются по [лицензии Unsplash](https://unsplash.com/license).

- https://images.unsplash.com/photo-1510414842594-a61c69b5ae57
- https://images.unsplash.com/photo-1470770841072-f978cf4d019e
- https://images.unsplash.com/photo-1518837695005-2083093ee35b
- https://images.unsplash.com/photo-1497250681960-ef046c08a56e
