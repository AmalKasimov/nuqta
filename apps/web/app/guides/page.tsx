import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { routes } from "@/lib/app/routes";
import { LOCALE_COOKIE, pickLocale } from "@/lib/i18n-locale";

export default async function Page() {
  redirect(routes.guides(pickLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get("accept-language"))));
}
