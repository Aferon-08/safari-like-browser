// The same actions drive the quick menus and the full preferences dialog.
const preferences = (() => {
  let section = "general",
    query = "";
  const categories = [
    ["general", "Settings2", "Основные"],
    ["tabs", "PanelsTopLeft", "Вкладки и панель"],
    ["look", "Palette", "Оформление"],
    ["home", "House", "Начальная страница"],
    ["search", "Search", "Поиск и адрес"],
    ["web", "Globe", "Сайты и чтение"],
    ["security", "ShieldCheck", "Защита и данные"],
    ["permissions", "LockKeyhole", "Разрешения"],
    ["advanced", "SlidersHorizontal", "Дополнительно"],
    ["about", "Info", "О браузере"],
  ];
  const shade = document.createElement("div");
  shade.id = "settingsShade";
  shade.hidden = true;
  body.insertBefore(shade, pop);
  const row = (label, control, description = "") =>
    '<div class="prefRow"><div>' +
    esc(label) +
    (description ? "<small>" + esc(description) + "</small>" : "") +
    "</div>" +
    control +
    "</div>";
  const sw = (key, label, desc = "") =>
    '<button class="prefRow setting" role="switch" aria-checked="' +
    !!prefs[key] +
    '" data-do="toggle:' +
    key +
    '"><span>' +
    esc(label) +
    (desc ? "<small>" + esc(desc) + "</small>" : "") +
    '</span><i class="switch"></i></button>';
  const nativeSwitch = (key, label, description = "") => {
    const option = env.options?.[key];
    if (!option) return "";
    const disabled = option.locked || env.private;
    const note = option.locked
      ? "Управляется системой"
      : env.private
        ? "Доступно в обычном окне"
        : description;
    return (
      '<button class="prefRow setting" role="switch" aria-checked="' +
      option.checked +
      '" data-do="nativeOption:' +
      key +
      '"' +
      (disabled ? " disabled" : "") +
      "><span>" +
      esc(label) +
      (note ? "<small>" + esc(note) + "</small>" : "") +
      '</span><i class="switch"></i></button>'
    );
  };
  const more = (key, icon, label) =>
    link("enginePage:" + key, icon, label, "↗");
  const pick = (key, label, opts, desc = "") =>
    row(
      label,
      '<select aria-label="' +
        esc(label) +
        '" data-pref="' +
        key +
        '">' +
        Object.entries(opts)
          .map(
            ([value, name]) =>
              '<option value="' +
              esc(value) +
              '" ' +
              (String(prefs[key]) === value ? "selected" : "") +
              ">" +
              esc(name) +
              "</option>",
          )
          .join("") +
        "</select>",
      desc,
    );
  const segments = (key, label, opts) =>
    '<div class="prefBlock"><strong>' +
    esc(label) +
    '</strong><div class="seg">' +
    Object.entries(opts)
      .map(
        ([v, name]) =>
          '<button data-do="set:' +
          key +
          ":" +
          v +
          '" aria-pressed="' +
          (prefs[key] === v) +
          '" class="' +
          (prefs[key] === v ? "on" : "") +
          '">' +
          esc(name) +
          "</button>",
      )
      .join("") +
    "</div></div>";
  const link = (action, icon, label, hint = "") =>
    item(action, icon, label, hint);
  const groupBox = (title, ...entries) =>
    '<section class="prefGroup"><h3>' +
    esc(title) +
    "</h3><div>" +
    entries.join("") +
    "</div></section>";
  function content(id) {
    switch (id) {
      case "general":
        return (
          groupBox(
            "При запуске",
            ...(env.windows
              ? [
                  link(
                    "defaultBrowser",
                    "Globe",
                    "Браузер по умолчанию",
                    "Настроить в Windows",
                  ),
                ]
              : []),
            sw(
              "restore",
              "Восстанавливать вкладки и рабочие пространства",
              "При отключении сохранённый список вкладок удаляется. Названия пространств остаются.",
            ),
            link(
              "profiles",
              "CircleUserRound",
              "Профили",
              env.private
                ? "Частное окно"
                : env.profiles.find((p) => p.id === env.id)?.name,
            ),
            link(
              "groups",
              "Layers",
              "Рабочие пространства",
              String(groups.length),
            ),
          ) +
          groupBox(
            "Память",
            pick(
              "sleep",
              "Выгрузка неактивных вкладок",
              {
                0: "Никогда",
                5: "Через 5 минут",
                20: "Через 20 минут",
                60: "Через час",
                120: "Через 2 часа",
              },
              "При выгрузке можно потерять несохранённый текст. Вкладки со звуком остаются открытыми.",
            ),
            sw("sleepPinned", "Выгружать и закреплённые вкладки"),
          ) +
          groupBox(
            "Загрузки",
            nativeSwitch("askFolder", "Спрашивать, куда сохранить файл"),
            nativeSwitch(
              "askNewTypes",
              "Спрашивать, что делать с новыми типами файлов",
            ),
            more("downloads", "Folder", "Папка загрузок и приложения"),
            sw("showDownloads", "Кнопка загрузок сверху"),
            sw("autoDownloads", "Открывать панель в начале загрузки"),
            sw("notifyDownload", "Сообщать о завершении загрузки"),
            link("downloads", "CircleArrowDown", "Текущие загрузки", "Ctrl+J"),
          )
        );
      case "tabs":
        return (
          groupBox(
            "Вид вкладок",
            segments("layout", "Расположение", {
              vertical: "Слева",
              separate: "Под адресом",
              compact: "В строке адреса",
            }),
            ...(prefs.layout === "vertical"
              ? [
                  segments("size", "Размер боковой панели", sizeNames),
                  sw(
                    "previews",
                    "Миниатюры страниц",
                    "Карточки обновляются при переключении вкладок.",
                  ),
                ]
              : prefs.layout === "separate"
                ? [sw("always", "Всегда показывать ряд вкладок")]
                : []),
            ...(!env.private
              ? [
                  sw(
                    "savePreviews",
                    "Сохранять снимки между запусками",
                    "До 80 миниатюр на профиль при включённом восстановлении вкладок. Снимки могут содержать личные данные. При выключении копии с диска удаляются.",
                  ),
                ]
              : []),
            sw("hoverCards", "Подсказки при наведении на вкладки"),
          ) +
          groupBox(
            "Поведение",
            sw(
              "linkPreview",
              "Предпросмотр внешних ссылок",
              "Показывать поверх страницы ссылки на другие сайты, которые открываются в новой вкладке. Shift + клик открывает предпросмотр вручную.",
            ),
            pick("closeFocus", "После закрытия вкладки", {
              next: "К следующей вкладке",
              previous: "К предыдущей вкладке",
              recent: "К последней активной",
            }),
            sw(
              "openBookmarks",
              "Открывать закладки в новой вкладке",
              "Пустая начальная страница будет использована повторно.",
            ),
            sw(
              "newBackground",
              "Открывать ссылки из новых окон в фоне",
              "Для ссылок, запрашивающих отдельное окно.",
            ),
            nativeSwitch(
              "linkBackground",
              "Открывать ссылки по Ctrl+клику в фоне",
            ),
            sw("muteNew", "Отключать звук в новых вкладках"),
          )
        );
      case "look":
        return (
          groupBox(
            "Интерфейс",
            segments("theme", "Тема", {
              system: "Как в системе",
              light: "Светлая",
              dark: "Тёмная",
            }),
            sw(
              "glass",
              "Жидкое стекло",
              "Преломление, размытие и блики на элементах интерфейса.",
            ),
            sw(
              "tint",
              "Отражать страницу в панелях",
              "При включённом стекле панели отображают цвета верхнего и левого краёв сайта.",
            ),
            sw(
              "glow",
              "Подсветка цветных элементов",
              "Цветное свечение индикатора загрузки, выбранных вкладок и переключателей.",
            ),
            sw("bar", "Показывать панель избранного", "Ctrl+Shift+B"),
          ) +
          groupBox(
            "Содержимое страниц",
            sw(
              "dark",
              "Всегда запрашивать тёмную тему",
              "По умолчанию сайты следуют теме Lume. Включите, чтобы запрашивать тёмную тему и при светлом интерфейсе. Нужна поддержка сайта.",
            ),
            ...prefs.exceptions.map((site, i) =>
              link("clearException:" + i, "Sun", site, "Убрать исключение"),
            ),
          )
        );
      case "home":
        return (
          groupBox(
            "Новая вкладка",
            sw(
              "startPage",
              "Показывать начальную страницу",
              "Если выключить, Ctrl+T откроет поиск поверх текущей вкладки. Для поиска в любой момент нажмите Ctrl+K.",
            ),
          ) +
          (env.private
            ? ""
            : groupBox(
                "Фоновое изображение",
                '<div class="walls">' +
                  Object.entries(wallpapers)
                    .map(
                      ([id, label]) =>
                        '<button title="' +
                        label +
                        '" aria-label="' +
                        label +
                        '" data-do="set:wall:' +
                        id +
                        '" class="' +
                        id +
                        (prefs.wall === id ? " on" : "") +
                        '" ' +
                        (id === "aurora"
                          ? ""
                          : 'style="background-image:url(assets/' +
                            id +
                            '.jpg)"') +
                        "></button>",
                    )
                    .join("") +
                  button("photo", "Plus", "Выбрать файл") +
                  "</div>",
              )) +
          groupBox(
            "Разделы",
            sw("favorites", "Избранное"),
            sw("report", "Отчёт о конфиденциальности"),
            sw("recent", "Недавно посещённые"),
            pick("recentCount", "Число недавних страниц", {
              4: "4 страницы",
              8: "8 страниц",
              12: "12 страниц",
            }),
          ) +
          groupBox(
            "Закладки",
            link("import", "Download", "Импорт из HTML…"),
            link("export", "Share", "Сохранить в HTML…"),
          )
        );
      case "search":
        return (
          groupBox(
            "Адресная строка",
            pick(
              "engine",
              "Поисковая система",
              Object.fromEntries(Object.keys(engines).map((x) => [x, x])),
            ),
            sw("fullURL", "Показывать полный адрес сайта"),
          ) +
          groupBox(
            "Предлагать при вводе",
            sw(
              "suggestTabs",
              "Открытые вкладки",
              "Поиск по всем рабочим пространствам этого окна.",
            ),
            sw("suggestBookmarks", "Закладки"),
            sw("suggestHistory", "Страницы из истории"),
          )
        );
      case "web":
        return (
          groupBox(
            "Перевод и языки",
            nativeSwitch(
              "translate",
              "Предлагать перевод страниц",
              "Перевести страницу вручную можно через меню страницы или по Ctrl+Shift+U.",
            ),
            more("languages", "Languages", "Языки и перевод"),
          ) +
          groupBox(
            "Веб-страницы",
            pick(
              "pageZoom",
              "Масштаб страниц",
              {
                75: "75%",
                90: "90%",
                100: "100%",
                110: "110%",
                125: "125%",
                150: "150%",
                175: "175%",
                200: "200%",
              },
              "Ctrl+0 возвращает выбранный масштаб.",
            ),
            pick(
              "popupPolicy",
              "Запросы на новое окно",
              { allow: "Открыть во вкладке", block: "Блокировать" },
              "Блокировка может помешать входу на некоторые сайты.",
            ),
          ) +
          groupBox(
            "Режим чтения · F9",
            pick("readerSize", "Размер текста", {
              16: "16 px",
              18: "18 px",
              21: "21 px",
              24: "24 px",
              28: "28 px",
            }),
            pick("readerWidth", "Ширина колонки", {
              560: "Узкая",
              725: "Обычная",
              920: "Широкая",
            }),
            sw("readerSans", "Шрифт без засечек"),
            '<p class="sampleText">Хороший день начинается с интересной истории.</p>',
          )
        );
      case "security":
        return (
          groupBox(
            "Защита от отслеживания",
            sw("block", "Блокировать известные трекеры"),
            sw(
              "gpc",
              "Отправлять сигнал Global Privacy Control",
              "Сообщать сайтам о нежелании передавать личные данные третьим лицам.",
            ),
            link("privacy", "Shield", "Статистика защиты"),
          ) +
          groupBox(
            "Данные профиля",
            sw(
              "saveHistory",
              "Сохранять историю посещений",
              "Не влияет на восстановление сеанса. В частном окне история всегда отключена.",
            ),
            link("clearCache", "Eraser", "Очистить кэш без выхода из сайтов"),
            link("clear", "Trash2", "Очистить историю и данные сайтов…"),
          )
        );
      case "permissions":
        return (
          groupBox(
            "Запрещать сайтам доступ",
            sw("noMedia", "Камера и микрофон"),
            sw("noLocation", "Местоположение"),
            sw("noNotifications", "Уведомления"),
            sw("noClipboard", "Чтение буфера обмена"),
          ) +
          groupBox(
            "Сохранённые решения",
            '<p class="prefHint">Настройки применяются к новым запросам. Чтобы отозвать выданные ранее разрешения, сбросьте сохранённые решения.</p>',
            link("revoke", "LockKeyhole", "Сбросить выданные разрешения"),
          )
        );
      case "advanced":
        return (
          groupBox(
            "Движок браузера",
            more("all", "SlidersHorizontal", "Все настройки Firefox"),
            more("addons", "Layers", "Расширения и темы"),
            more("sync", "UserRound", "Синхронизация Firefox"),
            '<p class="prefHint">Откроются в этом окне. Внешний вид панелей, поиск и рабочие пространства настраиваются в Lume.</p>',
          ) +
          groupBox(
            "Пароли и автозаполнение",
            nativeSwitch("rememberPasswords", "Предлагать сохранять пароли"),
            nativeSwitch(
              "fillPasswords",
              "Автоматически заполнять логины и пароли",
            ),
            nativeSwitch("generatePasswords", "Предлагать надёжные пароли"),
            nativeSwitch("passwordAlerts", "Предупреждать об утечках паролей"),
            more("passwords", "LockKeyhole", "Сохранённые пароли"),
            more("autofill", "UserRound", "Параметры автозаполнения"),
          ) +
          groupBox(
            "Сеть и конфиденциальность",
            nativeSwitch("httpsOnly", "Только HTTPS в обычных окнах"),
            nativeSwitch("httpsPrivate", "Только HTTPS в частных окнах"),
            more("privacy", "Shield", "Защита, файлы cookie и DNS"),
            more("permissions", "ShieldCheck", "Разрешения сайтов"),
          ) +
          groupBox(
            "Навигация и доступность",
            nativeSwitch("smooth", "Плавная прокрутка"),
            nativeSwitch("textZoom", "Масштабировать только текст"),
            nativeSwitch("searchOnType", "Искать на странице при вводе текста"),
            more("accessibility", "TextAlignStart", "Специальные возможности"),
          )
        );
      case "about":
        return (
          groupBox(
            "Версии",
            row("Lume", "<b>" + esc(env.version) + "</b>"),
            row("Gecko", esc(env.gecko)),
            more("all", "SlidersHorizontal", "Все настройки Firefox"),
            link("licenses", "FileText", "Лицензии компонентов"),
          ) +
          updates.section(groupBox, sw) +
          groupBox(
            "Сочетания клавиш",
            ...[
              ["Быстрый поиск", "Ctrl+K"],
              ["Рабочие пространства", "Ctrl+Shift+E"],
              ["Сменить пространство", "Ctrl+Alt+← / →"],
              ["Закладки", "Ctrl+B"],
              ["Обзор вкладок", "Ctrl+Shift+\\"],
              ["Вернуть вкладку", "Ctrl+Shift+T"],
              ["Чтение", "F9"],
              ["Настройки", "Ctrl+,"],
              ["Все настройки Firefox", "Ctrl+Shift+,"],
              ["Перевести страницу", "Ctrl+Shift+U"],
            ].map(([name, key]) => row(name, "<kbd>" + esc(key) + "</kbd>")),
          )
        );
    }
  }
  function refresh(reset = false) {
    if (type !== "settings") return;
    const pane = $("settingsBody");
    const y = reset ? 0 : pane.scrollTop;
    const focused = document.activeElement;
    const key = focused?.dataset?.do,
      select = focused?.dataset?.pref;
    for (const el of pop.querySelectorAll("[data-do^='prefCategory:']"))
      el.classList.toggle(
        "on",
        !query && el.dataset.do === "prefCategory:" + section,
      );
    const title = categories.find(([id]) => id === section)[2];
    $("prefTitle").textContent = query ? "Результаты поиска" : title;
    if (!query) pane.innerHTML = content(section);
    else {
      pane.replaceChildren();
      for (const [id, , name] of categories) {
        const node = document.createElement("div");
        node.innerHTML = content(id);
        for (const g of node.children) {
          if (!(name + " " + g.textContent).toLowerCase().includes(query))
            continue;
          g.firstElementChild.textContent =
            name + " · " + g.firstElementChild.textContent;
          pane.appendChild(g.cloneNode(true));
        }
      }
      if (!pane.children.length) pane.innerHTML = empty("Настройки не найдены");
    }
    pane.scrollTop = y;
    if (key || select)
      Array.from(pane.querySelectorAll("button,select"))
        .find((b) => (key ? b.dataset.do === key : b.dataset.pref === select))
        ?.focus({ preventScroll: true });
  }
  function open(initial = "general") {
    dismiss();
    query = "";
    section = initial;
    call("options").then((options) => {
      if (JSON.stringify(env.options) !== JSON.stringify(options)) {
        env.options = options;
        refresh();
      }
    });
    const nav = categories
      .map(([id, icon, label]) => item("prefCategory:" + id, icon, label))
      .join("");
    shade.hidden = false;
    $("layout").inert = true;
    show(
      "settings",
      null,
      '<div class="settingsNav"><h2>Настройки</h2><label>' +
        ico("Search", 16) +
        '<input id="prefSearch" type="search" aria-label="Поиск настроек" placeholder="Найти настройку"></label>' +
        nav +
        '</div><div class="settingsMain"><div class="prefTitle"><h2 id="prefTitle"></h2>' +
        button("dismiss", "X", "Закрыть") +
        '</div><div id="settingsBody"></div></div>',
      "settingsPane",
    );
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Настройки");
    $("prefSearch").oninput = (e) => {
      query = e.target.value.trim().toLowerCase();
      refresh(true);
    };
    pop.onchange = (e) => {
      if (e.target.dataset.pref)
        act("set:" + e.target.dataset.pref + ":" + e.target.value);
    };
    refresh(true);
    $("prefSearch").focus();
  }
  function leave() {
    pop.onchange = null;
    pop.removeAttribute("role");
    pop.removeAttribute("aria-label");
    shade.hidden = true;
    $("layout").inert = false;
  }
  function handle(a, k) {
    if (a === "enginePage") {
      dismiss();
      call("internalPage", k).catch(() => toast("Не удалось открыть страницу"));
    } else if (a === "nativeOption") {
      const option = env.options[k];
      if (option && !option.locked && !env.private)
        call("setOption", k, !option.checked)
          .then((options) => {
            env.options = options;
            for (const button of pop.querySelectorAll(
              "[data-do='nativeOption:" + k + "']",
            ))
              button.setAttribute("aria-checked", String(options[k].checked));
          })
          .catch(() => toast("Не удалось сохранить настройку"));
    } else if (a === "defaultBrowser") {
      call("defaultBrowser")
        .then(() =>
          toast("В параметрах Windows выберите Lume для HTTP и HTTPS"),
        )
        .catch(() => toast("Откройте «Приложения по умолчанию» в Windows"));
    } else if (a === "prefCategory") {
      section = k;
      query = "";
      $("prefSearch").value = "";
      refresh(true);
      motion($("settingsBody"), [{ opacity: 0.58 }, { opacity: 1 }], 175);
    } else if (a === "clearCache")
      call("clearCache")
        .then(() => toast("Кэш очищен"))
        .catch(() => toast("Не удалось очистить кэш"));
    else if (a === "clearException") {
      prefs.exceptions.splice(Number(k), 1);
      apply();
    } else return false;
    return true;
  }
  return { open, leave, refresh, handle };
})();
