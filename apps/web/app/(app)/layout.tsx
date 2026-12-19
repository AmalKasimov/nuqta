import { AppShell } from "./AppShell";

// Оболочка приложения: провайдеры, сайдбар (S7). Экраны — дочерние маршруты (docs/04 «Маршруты»).
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
