# Дизайн-система генератора гекскроула

Перенесена из листа персонажа «Поиски Славы и Удачи».

| | |
|---|---|
| Источник | `dexius9669/fame-fortune_charsheet` |
| Файл | `src/ui/style.css` |
| Коммит | `4d9b5ca55c03ef9c7ba1be75235afd7ba98534bf` (`origin/main`, версия 2.2.0) |
| Дата сверки | 12 декабря 2026 |

Перенесены токены, типографика, базовые и составные компоненты, реально
используемые генератором. React-компоненты, таблицы вооружения, имущества и
журнала персонажа не копировались: их нет в гекскроуле.

## 1. Где живёт система

Единый блок `<style>` в `DaD_Hexcrawl.html`. Никаких внешних CSS-файлов.
Шрифты встроены как `@font-face` с `data:font/woff2;base64` — файл
открывается с `file://` и работает без сети.

## 2. Токены

### 2.1. Цвет

| Токен | Dark | Light |
|---|---|---|
| `--bg` | `#282828` | `#fbf1c7` |
| `--surface-1` | `#1d2021` | `#f9f5d7` |
| `--surface-2` | `#3c3836` | `#ebdbb2` |
| `--surface-3` | `#504945` | `#d5c4a1` |
| `--border` | `#665c54` | `#bdae93` |
| `--border-strong` | `#928374` | `#7c6f64` |
| `--text` | `#ebdbb2` | `#282828` |
| `--text-2` | `#bdae93` | `#665c54` |
| `--accent` | `#fabd2f` | `#af3a03` |
| `--accent-ink` | `#282828` | `#fbf1c7` |
| `--positive` | `#b8bb26` | `#536000` |
| `--negative` | `#fb4934` | `#9d0006` |
| `--negative-text` | `#ff7b65` | `#9d0006` |
| `--info` | `#83a598` | `#076678` |
| `--warning` | `#fabd2f` | `#935400` |

Тема задаётся атрибутом `:root[data-theme="light"]`; по умолчанию —
`data-theme="dark"` в `<html>`. Токены объявлены только в двух местах:
`:root` и `:root[data-theme="light"]`.

### 2.2. Типографика

| Токен | Значение |
|---|---|
| `--font-body` | `"Gentium Book Plus", "Noto Sans Runic", Georgia, serif` |
| `--font-heading` | `"Averia Serif Libre", "Gentium Book Plus", "Noto Sans Runic", Georgia, serif` |
| `--font-display` | `"Aladin", "Gentium Book Plus", Georgia, serif` |
| `--font-runic` | `"Noto Sans Runic", serif` |
| `--text-xs` … `--text-6xl` | 14, 16, 17, **18**, 19, 20, 22, 24, 26, 28, 32 px |
| `--text-stat` | 30 px |
| `--leading-tight/heading/body/ui` | 1.2 / 1.25 / 1.5 / 1.3 |

Основной текст — `--text-base` = 18 px. Размер не уменьшается на мобильных.
Капслок в подписях полей не используется. Числовые значения получают
`font-variant-numeric: tabular-nums` через `.enc-output`, `.results`,
`.facts`, `#rollCounter`, `.zoom-label`.

Averia Serif Libre и Aladin не содержат кириллицы: русские заголовки и
фирменный блок отображаются кириллическим fallback-ом Gentium Book Plus —
так же, как в эталонном приложении. Noto Sans Runic даёт фирменный знак `ᚠ`.

### 2.3. Отступы и размеры

| Токен | Значение |
|---|---|
| `--s1`–`--s6` | 4 / 8 / 12 / 16 / 24 / 32 px |
| `--control-h` | 40 px |
| `--control-h-lg` | 44 px |
| `--field-h` | 42 px |
| `--control-radius` | 3 px |
| `--border-w` | 1 px |
| `--focus` | `2px solid var(--accent)`, offset 3 px |
| `--w-sheet` | 52 rem (832 px) |
| `--w-wide` | 70.75 rem (1132 px) |
| `--control-px` | 12 px |

Ширина оболочки зависит от вкладки: `Гекс` — 1132 px (две колонки),
`Карта` — весь экран, `Путь` / `Встречи` / `Логова` / `Сокровища` — 832 px,
чтобы строки не растягивались на широких мониторах.

## 3. Компоненты

Все стили — плоские правила по классам; никаких `!important`, кроме
технического `[hidden] { display: none !important; }`, который нужен,
потому что `display: flex/grid` компонентов перебивает браузерное правило.

| Компонент | Классы / элементы | Примечание |
|---|---|---|
| Основная кнопка | `button.action` | акцентная заливка, `--accent-ink`, вес 700 |
| Вторичная кнопка | `button`, `button.tool-btn` | прозрачный фон, рамка `--border-strong` |
| Текстовая кнопка | `button.text-button` | без рамки, акцентный цвет, подчёркивание на hover |
| Опасное действие | `button.btn-clear`, `.danger` | цвет `--negative-text` |
| Иконочная кнопка | `button.icon-button`, `#themeToggle` | 40×40 |
| Поле | `input`, `select`, `textarea` | 42 px, `--surface-1`, рамка `--border-strong` |
| Флажок | `.check` + `input[type=checkbox]` | `accent-color`, 18 px |
| Группа полей | `.controls`, `.fields`, `.field` | `.controls` — старая разметка, `.fields` — новая |
| Заголовок раздела | `.section-heading > h2`, `.panel > h3` | Averia, линия снизу |
| Вкладки | `.tab-bar` + `.tab-btn[.active]` | подчёркивание акцентом, `aria-selected` |
| Раскрываемый блок | `details.details`, `summary` | заголовок Averia, маркер убирается |
| Меню «Ещё» | `details.map-more` | одна кнопка-сводка + панель действий |
| Таблица фактов | `.facts > div > dt/dd` | двухколоночная сетка, линия между строками |
| Строка результата | `.enc-step`, `.enc-label`, `.enc-val` | линия-разделитель, без карточек |
| Компактный список | `.obj-row`, `.history-entry` | строка + линия, как в имуществе листа |
| Уведомление | `.warning`, `.error-banner` | левая граница `--warning` / `--negative-text` |
| Пустое состояние | `.empty`, `.hint` | курсив / вторичный цвет |
| Вложенный тайник | `details.enc-cache` | левая граница 2 px вместо рамки |
| Легенда карты | `.map-legend`, `.legend-item`, `.legend-icon` | canvas-иконки, без отдельных карточек |

## 4. Исключение: картографическая палитра

Само полотно карты **не** перекрашивается в Gruvbox и не зависит от темы:

| Токен | Значение |
|---|---|
| `--map-paper` | `#f4efe3` |
| `--map-paper-2` | `#e2dccb` |
| `--map-ink` | `#3a3226` |
| `--map-line` | `#8d897d` |

Тёплая бумага, пастельные заливки, векторные символы, границы гексов,
поселения, укрепления, дороги, реки и координаты остаются прежними.
Тема меняет только интерфейс вокруг полотна. PNG-экспорт рисует карту теми
же константами `MAP_PALETTE`, поэтому не зависит от выбранной темы.

## 5. Тема

- Ключ: `psiu:fame-fortune:theme` — тот же, что у листа персонажа.
- Значения: `dark` (по умолчанию) и `light`.
- Запись: только по нажатию `#themeToggle`.
- Чтение: инлайновый скрипт в `<head>` до `<style>`, поэтому вспышки
  противоположной темы нет.
- Игровые данные приложений не пересекаются: генератор пишет только свои
  ключи `dadMapStateV4`, `dadHexHistory`, `dadHexCounter`.
- `meta[name="theme-color"]` обновляется вместе с темой.
