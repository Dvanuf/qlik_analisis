# Собранные версии qlik-analyzer

Здесь хранятся **все** сборки десктоп-приложения. Ничего не удаляется — каждая новая
версия добавляется рядом с предыдущими. Полное описание изменений — в `CHANGELOG.md`
в корне проекта, исходники каждой версии — в git по тегу `v<версия>`.

Начиная с **0.7.0** сборки выкладываются и как GitHub Releases — по ссылке
[`Releases`](https://github.com/Dvanuf/qlik_analisis/releases):

| Версия | Релиз |
|---|---|
| 0.41.0 | [v0.41.0 — smoke отдельно от main и с поведенческими шагами, noUnused-флаги и чистка мёртвого кода, статусы аудита](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.41.0) |
| 0.40.0 | [v0.40.0 — одна карточка сверки с ручным путём, сетевые тесты на заглушке, JUnit для analyze-all](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.40.0) |
| 0.39.0 | [v0.39.0 — честные оценки («не проверено» вместо 100), навигация, «Применить» с подсветкой правки, форматтер с комментариями](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.39.0) |
| 0.38.0 | [v0.38.0 — остановка вреда: форматтер не меняет смысл скрипта, переход к строке, JUnit при провале, «Формирование», парсер `//` в `$(…)`](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.38.0) |
| 0.29.4 | [v0.29.4 — «Оценка неполная»: цифры извлечения и точная причина](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.29.4) |
| 0.29.3 | [v0.29.3 — карточка качества: как прошёл прогон и точная причина пропусков](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.29.3) |
| 0.29.2 | [v0.29.2 — фикс: чистые домены выпадали из оценки («Балл домена недоступен»)](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.29.2) |
| 0.29.1 | [v0.29.1 — «Формирование» упрощено: только модель; честная карточка при пропусках](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.29.1) |
| 0.29.0 | [v0.29.0 — «Формирование»: модель в трёх состояниях, «Качество модели» сверху, проблемы по типам](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.29.0) |
| 0.28.1 | [v0.28.1 — форматтер: запятые аргументов не режут поле; «//» внутри [скобок] — не комментарий](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.28.1) |
| 0.28.0 | [v0.28.0 — частичное форматирование: панель «Что форматировать» по вкладкам ///$tab](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.28.0) |
| 0.27.3 | [v0.27.3 — фикс релизного процесса (0.27.2 ушла с устаревшим бандлом); предохранитель маскирования](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.27.3) |
| 0.27.2 | [v0.27.2 — фикс: «Формат» не менял скрипты с комментариями //](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.27.2) |
| 0.27.1 | [v0.27.1 — фикс: схема модели данных была пуста при анализе файла/скрипта; smoke проверяет «Формирование»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.27.1) |
| 0.27.0 | [v0.27.0 — «Формирование»: схема модели данных с пометками проблем и карточкой «Качество модели»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.27.0) |
| 0.26.1 | [v0.26.1 — фикс сброса галочки «Включить» GitLab при сохранении](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.26.1) |
| 0.26.0 | [v0.26.0 — включения раскрываются из GitLab автоматически (карточка на «Подключении»)](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.26.0) |
| 0.25.2 | [v0.25.2 — вкладка «Формирование» работает: lineage доезжает до интерфейса](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.25.2) |
| 0.25.1 | [v0.25.1 — включения не теряются при переанализе; баннер нераскрытых включений в «Формировании»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.25.1) |
| 0.25.0 | [v0.25.0 — вкладка «Формирование»: lineage-граф структуры приложения; фикс кириллических меток парсера](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.25.0) |
| 0.24.3 | [v0.24.3 — таблица подключений: шапка совпадает с ячейками; «Формат» с понятным исходом](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.24.3) |
| 0.24.2 | [v0.24.2 — «Формат» по кнопке с видимым эффектом, однострочные LOAD разбираются, без столбца «Владелец»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.24.2) |
| 0.24.1 | [v0.24.1 — форматтер v2 по спецификации QVS: маскирование, стек с типами, LOAD-поля с ведущими запятыми, предупреждения](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.24.1) |
| 0.24.0 | [v0.24.0 — правила форматирования видны в приложении и настраиваются](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.24.0) |
| 0.23.3 | [v0.23.3 — QRS по сессии хаба (без сертификатов), авто-pull клона перед анализом](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.23.3) |
| 0.23.2 | [v0.23.2 — явная диагностика «QRS не настроен» в блоке включений](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.23.2) |
| 0.23.1 | [v0.23.1 — include-файлы: путь подключения из QRS, авточтение при доступном ресурсе](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.23.1) |
| 0.23.0 | [v0.23.0 — раскрытие включаемых файлов: анализ скриптов-заглушек $(Must_Include)](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.23.0) |
| 0.22.4 | [v0.22.4 — тепловые ячейки «Оценок по доменам» в сводном отчёте](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.22.4) |
| 0.22.3 | [v0.22.3 — один отмеченный отсчёт ведёт в «Оценку», кнопка рельсы строкой](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.22.3) |
| 0.22.2 | [v0.22.2 — рельса меню: без «пустых» групп, кнопка по центру, иконки 18px, адаптивный шрифт](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.22.2) |
| 0.22.1 | [v0.22.1 — клик «Оценка» до анализа не роняет интерфейс](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.22.1) |
| 0.22.0 | [v0.22.0 — закрытие бэклога: оценка-карточка, выбор галочками, форматирование и синхронная прокрутка, системные переменные](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.22.0) |
| 0.21.5 | [v0.21.5 — шапка свёрнутого меню: логотип по центру, кнопка под ним](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.5) |
| 0.21.4 | [v0.21.4 — подсказка ключей Z.ai без привязки к бесплатной модели](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.4) |
| 0.21.3 | [v0.21.3 — автоповтор при rate limit, поддержка ключа подписки Coding Plan](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.3) |
| 0.21.3 | [v0.21.3 — автоповтор при rate limit провайдера ИИ (Retry-After)](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.3) |
| 0.21.2 | [v0.21.2 — «Запросить ИИ» в «Улучшенном скрипте» со статусом, ошибкой в панели и подсветкой изменений](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.2) |
| 0.21.1 | [v0.21.1 — шрифт меню крупнее и масштабируется регулятором](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.1) |
| 0.21.0 | [v0.21.0 — меню вкладок по образцу: поиск, сворачиваемые группы, иконки, рельса, статус сессии](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.21.0) |
| 0.20.1 | [v0.20.1 — склейка балла и вердикта «44слабо» в «Оценке» исправлена](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.20.1) |
| 0.20.0 | [v0.20.0 — закрытие ROADMAP: R022/R023/R024, сайдбар слева, версия в шапке, CI GitLab](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.20.0) |
| 0.19.1 | [v0.19.1 — P002 по формулам, а не подписям: реюз мастер-меры не флагается, имена объектов вместо GUID, исходная формула в панели](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.19.1) |
| 0.19.0 | [v0.19.0 — ревизия каталога правил v2: 16 шумных выключены по умолчанию, новые P013 (смесь алфавитов) и S020 (секреты), NFC, cp1251](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.19.0) |
| 0.18.9 | [v0.18.9 — качество находок Q002 на кириллице: голое слово не «поле», границы строк Unicode, операторы скрипта не выражения](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.9) |
| 0.18.8 | [v0.18.8 — колонка находок в «Скрипте загрузки» удвоена](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.8) |
| 0.18.7 | [v0.18.7 — ложная находка «Поле «_» не найдено» на кириллице](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.7) |
| 0.18.6 | [v0.18.6 — исправление desKey7 (NTLMv1-ответы по вектору MS-NLMP)](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.6) |
| 0.18.5 | [v0.18.5 — NTLMv2-ответы по MS-NLMP](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.5) |
| 0.18.4 | [v0.18.4 — NTLM: пустое LM-поле](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.4) |
| 0.18.3 | [v0.18.3 — NTLM: поле «Домен»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.3) |
| 0.18.2 | [v0.18.2 — NTLM 200 без cookie = успех](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.2) |
| 0.18.1 | [v0.18.1 — NTLM-вход: правильный endpoint](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.1) |
| 0.18.0 | [v0.18.0 — NTLM-вход в QlikView AccessPoint](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.18.0) |
| 0.17.2 | [v0.17.2 — Kerberos-вход в AccessPoint](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.17.2) |
| 0.17.1 | [v0.17.1 — вход по профилю: AccessPoint для QV](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.17.1) |
| 0.17.0 | [v0.17.0 — профили серверов Sense / QlikView](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.17.0) |
| 0.16.0 | [v0.16.0 — QlikView-скриптовые правила, покрытие анализа](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.16.0) |
| 0.15.6 | [v0.15.6 — раскладка «Улучшенного скрипта»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.6) |
| 0.15.5 | [v0.15.5 — тепловая карта без пустых доменов](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.5) |
| 0.15.4 | [v0.15.4 — скрипты в стилистике Sense](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.4) |
| 0.15.3 | [v0.15.3 — корневой фикс пустой «Оценки»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.3) |
| 0.15.2 | [v0.15.2 — «Оценка» доведена до макета](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.2) |
| 0.15.1 | [v0.15.1 — правки по живому прогону](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.1) |
| 0.15.0 | [v0.15.0 — сводный отчёт: аналитика группы](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.15.0) |
| 0.14.0 | [v0.14.0 — тексты правил, доработка вкладок](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.14.0) |
| 0.13.1 | [v0.13.1 — «Оценка» после анализа и по макету](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.13.1) |
| 0.13.0 | [v0.13.0 — вкладка «Оценка», навигация по группам](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.13.0) |
| 0.12.0 | [v0.12.0 — оценка v2 и согласованность цифр](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.12.0) |
| 0.11.0 | [v0.11.0 — UI-фиксы: тёмная тема, вкладки, шапка](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.11.0) |
| 0.10.0 | [v0.10.0 — UX: тосты, горячие клавиши, поиск в скрипте](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.10.0) |
| 0.9.0 | [v0.9.0 — вкладка «Улучшенный скрипт»](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.9.0) |
| 0.8.6 | [v0.8.6 — модуль репозитория QRS](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.6) |
| 0.8.5 | [v0.8.5 — ИИ-чат помнит переписку, шрифт регулируемый](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.5) |
| 0.8.4 | [v0.8.4 — настоящая ошибка провайдера и рабочие запросы к Z.ai](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.4) |
| 0.8.3 | [v0.8.3 — ИИ-чат и правка промпта](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.3) |
| 0.8.2 | [v0.8.2 — исправления ИИ-чата и вёрстки](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.2) |
| 0.8.1 | [v0.8.1 — веб-интерфейс ИИ-чата на сервере](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.1) |
| 0.8.0 | [v0.8.0 — серверный ИИ-слой](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.8.0) |
| 0.7.0 | [v0.7.0 — десктопный ИИ-слой](https://github.com/Dvanuf/qlik_analisis/releases/tag/v0.7.0) |

| Файл | Платформа | Архитектура | Размер | Версия |
|---|---|---|---|---|
| `Qlik Analyzer-0.18.6-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.6 |
| `Qlik Analyzer-0.18.6-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.6 |
| `Qlik Analyzer-0.18.6-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.6 |
| `Qlik Analyzer-0.18.5-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.5 |
| `Qlik Analyzer-0.18.5-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.5 |
| `Qlik Analyzer-0.18.5-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.5 |
| `Qlik Analyzer-0.18.4-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.4 |
| `Qlik Analyzer-0.18.4-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.4 |
| `Qlik Analyzer-0.18.4-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.4 |
| `Qlik Analyzer-0.18.3-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.3 |
| `Qlik Analyzer-0.18.3-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.3 |
| `Qlik Analyzer-0.18.3-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.3 |
| `Qlik Analyzer-0.18.2-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.2 |
| `Qlik Analyzer-0.18.2-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.2 |
| `Qlik Analyzer-0.18.2-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.2 |
| `Qlik Analyzer-0.18.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.1 |
| `Qlik Analyzer-0.18.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.1 |
| `Qlik Analyzer-0.18.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.1 |
| `Qlik Analyzer-0.18.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.18.0 |
| `Qlik Analyzer-0.18.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.18.0 |
| `Qlik Analyzer-0.18.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.18.0 |
| `Qlik Analyzer-0.17.2-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.17.2 |
| `Qlik Analyzer-0.17.2-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.17.2 |
| `Qlik Analyzer-0.17.2-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.17.2 |
| `Qlik Analyzer-0.17.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.17.1 |
| `Qlik Analyzer-0.17.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.17.1 |
| `Qlik Analyzer-0.17.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.17.1 |
| `Qlik Analyzer-0.17.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.17.0 |
| `Qlik Analyzer-0.17.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.17.0 |
| `Qlik Analyzer-0.17.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.17.0 |
| `Qlik Analyzer-0.16.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.16.0 |
| `Qlik Analyzer-0.16.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.16.0 |
| `Qlik Analyzer-0.16.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.16.0 |
| `Qlik Analyzer-0.15.6-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.6 |
| `Qlik Analyzer-0.15.6-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.6 |
| `Qlik Analyzer-0.15.6-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.6 |
| `Qlik Analyzer-0.15.5-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.5 |
| `Qlik Analyzer-0.15.5-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.5 |
| `Qlik Analyzer-0.15.5-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.5 |
| `Qlik Analyzer-0.15.4-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.4 |
| `Qlik Analyzer-0.15.4-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.4 |
| `Qlik Analyzer-0.15.4-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.4 |
| `Qlik Analyzer-0.15.3-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.3 |
| `Qlik Analyzer-0.15.3-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.3 |
| `Qlik Analyzer-0.15.3-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.3 |
| `Qlik Analyzer-0.15.2-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.2 |
| `Qlik Analyzer-0.15.2-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.2 |
| `Qlik Analyzer-0.15.2-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.2 |
| `Qlik Analyzer-0.15.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.1 |
| `Qlik Analyzer-0.15.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.1 |
| `Qlik Analyzer-0.15.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.1 |
| `Qlik Analyzer-0.15.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.15.0 |
| `Qlik Analyzer-0.15.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.15.0 |
| `Qlik Analyzer-0.15.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.15.0 |
| `Qlik Analyzer-0.14.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.14.0 |
| `Qlik Analyzer-0.14.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.14.0 |
| `Qlik Analyzer-0.14.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.14.0 |
| `Qlik Analyzer-0.13.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.13.1 |
| `Qlik Analyzer-0.13.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.13.1 |
| `Qlik Analyzer-0.13.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.13.1 |
| `Qlik Analyzer-0.13.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.13.0 |
| `Qlik Analyzer-0.13.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.13.0 |
| `Qlik Analyzer-0.13.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.13.0 |
| `Qlik Analyzer-0.12.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.12.0 |
| `Qlik Analyzer-0.12.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.12.0 |
| `Qlik Analyzer-0.12.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.12.0 |
| `Qlik Analyzer-0.11.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.11.0 |
| `Qlik Analyzer-0.11.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.11.0 |
| `Qlik Analyzer-0.11.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.11.0 |
| `Qlik Analyzer-0.10.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.10.0 |
| `Qlik Analyzer-0.10.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.10.0 |
| `Qlik Analyzer-0.10.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.10.0 |
| `Qlik Analyzer-0.9.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.9.0 |
| `Qlik Analyzer-0.9.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.9.0 |
| `Qlik Analyzer-0.9.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.9.0 |
| `Qlik Analyzer-0.8.4-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.8.4 |
| `Qlik Analyzer-0.8.4-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.8.4 |
| `Qlik Analyzer-0.8.4-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.8.4 |
| `Qlik Analyzer-0.8.2-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.8.2 |
| `Qlik Analyzer-0.8.2-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.8.2 |
| `Qlik Analyzer-0.8.2-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.8.2 |
| `Qlik Analyzer-0.8.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.8.1 |
| `Qlik Analyzer-0.8.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.8.1 |
| `Qlik Analyzer-0.8.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.8.1 |
| `Qlik Analyzer-0.8.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.8.0 |
| `Qlik Analyzer-0.8.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.8.0 |
| `Qlik Analyzer-0.8.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.8.0 |
| `Qlik Analyzer-0.7.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.7.0 |
| `Qlik Analyzer-0.7.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.7.0 |
| `Qlik Analyzer-0.7.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.7.0 |
| `Qlik Analyzer-0.6.3-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.6.3 |
| `Qlik Analyzer-0.6.3-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.6.3 |
| `Qlik Analyzer-0.6.3-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.6.3 |
| `Qlik Analyzer-0.6.2-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.6.2 |
| `Qlik Analyzer-0.6.2-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.6.2 |
| `Qlik Analyzer-0.6.2-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.6.2 |
| `Qlik Analyzer-0.6.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.6.1 |
| `Qlik Analyzer-0.6.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.6.1 |
| `Qlik Analyzer-0.6.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.6.1 |
| `Qlik Analyzer-0.6.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.6.0 |
| `Qlik Analyzer-0.6.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.6.0 |
| `Qlik Analyzer-0.6.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.6.0 |
| `Qlik Analyzer-0.5.6-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.5.6 |
| `Qlik Analyzer-0.5.6-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.6 |
| `Qlik Analyzer-0.5.6-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.5.6 |
| `Qlik Analyzer-0.5.5-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 108 МБ | 0.5.5 |
| `Qlik Analyzer-0.5.5-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.5 |
| `Qlik Analyzer-0.5.5-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.5.5 |
| `Qlik Analyzer-0.5.4-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.5.4 |
| `Qlik Analyzer-0.5.4-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.4 |
| `Qlik Analyzer-0.5.4-arm64-mac.zip` | macOS | Apple Silicon (архив) | 129 МБ | 0.5.4 |
| `Qlik Analyzer-0.5.3-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.5.3 (пересборка 26.10.2026) |
| `Qlik Analyzer-0.5.3-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.3 (пересборка 26.10.2026) |
| `Qlik Analyzer-0.5.3-arm64-mac.zip` | macOS | Apple Silicon (архив) | 129 МБ | 0.5.3 (пересборка 26.10.2026) |
| `Qlik Analyzer-0.5.2-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.5.2 |
| `Qlik Analyzer-0.5.2-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.2 |
| `Qlik Analyzer-0.5.2-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.5.2 |
| `Qlik Analyzer-0.5.1-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.5.1 |
| `Qlik Analyzer-0.5.1-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.1 |
| `Qlik Analyzer-0.5.1-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.5.1 |
| `Qlik Analyzer-0.5.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.5.0 |
| `Qlik Analyzer-0.5.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.5.0 |
| `Qlik Analyzer-0.5.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.5.0 |
| `Qlik Analyzer-0.4.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.4.0 |
| `Qlik Analyzer-0.4.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.4.0 |
| `Qlik Analyzer-0.4.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.4.0 |
| `Qlik Analyzer-0.3.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.3.0 |
| `Qlik Analyzer-0.3.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.3.0 |
| `Qlik Analyzer-0.3.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.3.0 |
| `Qlik Analyzer-0.2.0-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.2.0 |
| `Qlik Analyzer-0.2.0-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.2.0 |
| `Qlik Analyzer-0.2.0-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.2.0 |
| `Qlik Analyzer-0.1.20-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.20 |
| `Qlik Analyzer-0.1.20-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.20 |
| `Qlik Analyzer-0.1.20-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.20 |
| `Qlik Analyzer-0.1.19-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.19 |
| `Qlik Analyzer-0.1.19-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.19 |
| `Qlik Analyzer-0.1.19-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.19 |
| `Qlik Analyzer-0.1.18-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.18 |
| `Qlik Analyzer-0.1.18-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.18 |
| `Qlik Analyzer-0.1.18-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.18 |
| `Qlik Analyzer-0.1.17-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.17 |
| `Qlik Analyzer-0.1.17-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.17 |
| `Qlik Analyzer-0.1.17-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.17 |
| `Qlik Analyzer-0.1.16-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.16 |
| `Qlik Analyzer-0.1.16-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.16 |
| `Qlik Analyzer-0.1.16-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.16 |
| `Qlik Analyzer-0.1.15-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.15 |
| `Qlik Analyzer-0.1.15-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.15 |
| `Qlik Analyzer-0.1.15-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.15 |
| `Qlik Analyzer-0.1.14-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.14 |
| `Qlik Analyzer-0.1.14-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.14 |
| `Qlik Analyzer-0.1.14-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.14 |
| `Qlik Analyzer-0.1.13-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.13 |
| `Qlik Analyzer-0.1.13-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.13 |
| `Qlik Analyzer-0.1.13-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.13 |
| `Qlik Analyzer-0.1.12-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.12 |
| `Qlik Analyzer-0.1.12-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.12 |
| `Qlik Analyzer-0.1.12-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.12 |
| `Qlik Analyzer-0.1.11-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.11 |
| `Qlik Analyzer-0.1.11-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.11 |
| `Qlik Analyzer-0.1.11-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.11 |
| `Qlik Analyzer-0.1.10-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.10 |
| `Qlik Analyzer-0.1.10-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.10 |
| `Qlik Analyzer-0.1.10-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.10 |
| `Qlik Analyzer-0.1.10-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.10 |
| `Qlik Analyzer-0.1.10-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.10 |
| `Qlik Analyzer-0.1.9-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.9 |
| `Qlik Analyzer-0.1.9-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.9 |
| `Qlik Analyzer-0.1.9-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.9 |
| `Qlik Analyzer-0.1.8-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.8 |
| `Qlik Analyzer-0.1.8-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.8 |
| `Qlik Analyzer-0.1.8-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.8 |
| `Qlik Analyzer-0.1.7-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.7 |
| `Qlik Analyzer-0.1.7-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.7 |
| `Qlik Analyzer-0.1.7-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.7 |
| `Qlik Analyzer-0.1.6-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.6 |
| `Qlik Analyzer-0.1.6-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.6 |
| `Qlik Analyzer-0.1.6-arm64-mac.zip` | macOS | Apple Silicon (архив) | 115 МБ | 0.1.6 |
| `Qlik Analyzer-0.1.5-x64.exe` | Windows | x64 (NSIS-инсталлятор) | 107 МБ | 0.1.5 |
| `Qlik Analyzer-0.1.5-arm64.dmg` | macOS | Apple Silicon (установщик) | 115 МБ | 0.1.5 |

Служебные каталоги: `win-unpacked/` (распакованная Windows-версия), `mac/` (Intel x64),
`mac-arm64/` (Apple Silicon) — пересобираются при каждой сборке.

## Пересборка конкретной версии

```bash
cd qlik-analyzer
git checkout v0.1.5
cd desktop && npm ci && npm run build
npx electron-builder --win --x64 --config.win.target=nsis
npx electron-builder --mac dmg
```

## Установка на Windows

`Qlik Analyzer-0.1.5-x64.exe` — установщик NSIS: спросит папку, создаст ярлык на рабочем столе.
Приложение пока не подписано — SmartScreen предупредит, нужно «Подробнее» → «Выполнить в любом случае».

macOS-сборки (`.dmg` и `.zip`) лежат в этом каталоге, на рабочем столе и
прикреплены к GitHub Releases.

Windows-пакеты (`.exe`) собираются в CI — workflow **CI**, артефакт
`qlik-analyzer-windows` (108 МБ). С версии **0.8.2** `.exe` скачивается из
GitHub Actions по коммиту версии и прикрепляется к GitHub Releases.
