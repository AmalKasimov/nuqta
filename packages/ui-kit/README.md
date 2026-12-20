# @nuqta/ui-kit

UI-примитивы Nuqta, написаны на хакатоне. Сторонний код внутри — только открытые библиотеки из `package.json` (`motion`, React).

Список: Button, IconButton, Card, Tabs, Badge, Chip, ChipGroup, Input, Textarea (авто-рост), Skeleton, Spinner, Toast (ToastProvider, useToast), SegmentedControl; утилиты `cx`, `formatInt`, токены движения (`ease`, `dur`, `spring`, `press`); i18n-обвязка (`I18nProvider`, `useT`, `useLocale`).

Правила: цвета только из CSS-переменных `apps/web/app/globals.css` (Tailwind-классы `bg-accent`, `text-ink` и т. д.), движение только transform и opacity, `prefers-reduced-motion` отключает пружины и сдвиги. Подписи компонентов приходят из словаря приложения (ключи `ui.*`).

История: первая версия пакета была перенесена агентом из нашей закрытой библиотеки looks (коммит `0f365f6`). По п. 10b правил это не проходит (исключение только для открытых библиотек), поэтому 20.12 пакет переписан с нуля с тем же API, а референс looks удалён из репо.
