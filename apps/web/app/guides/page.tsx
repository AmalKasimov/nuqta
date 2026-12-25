import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { routes } from "@/lib/app/routes";
import { LOCALE_COOKIE, parseLocale } from "@/lib/i18n-locale";

export default async function Page() {
  redirect(routes.guides(parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)));
}
