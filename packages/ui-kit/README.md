# @nuqta/ui-kit

Перенесено из нашей библиотеки компонентов (looks), адаптировано на хакатоне.

Что взято из `refs/looks-code/src/ui`, `src/lib`, `src/i18n`, `src/motion` (структура API, состояния, поведение нажатия и индикаторов), и что переписано под Nuqta: токены docs/01 вместо looks-токенов, без Radix, react-router, i18next и Tailwind-классов проекта looks, Next 16 + React 19, `motion`.

Список: Button, IconButton, Card, Tabs, Badge, Chip, ChipGroup, Input, Textarea (авто-рост), Skeleton, Spinner, Toast (ToastProvider, useToast), SegmentedControl; утилиты `cx`, `formatInt`, токены движения (`ease`, `dur`, `spring`, `press`); i18n-обвязка (`I18nProvider`, `useT`, `useLocale`).

Правила: цвета только из CSS-переменных `apps/web/app/globals.css` (Tailwind-классы `bg-accent`, `text-ink` и т. д.), движение только transform и opacity, `prefers-reduced-motion` отключает пружины и сдвиги. Подписи компонентов приходят из словаря приложения (ключи `ui.*`).

Подключение: `transpilePackages: ["@nuqta/ui-kit"]` и `@source "../../../packages/ui-kit/src"` в globals.css.
