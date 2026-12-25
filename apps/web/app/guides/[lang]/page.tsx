import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideLinks } from "@/components/guides/GuideArticle";
import { GuideShell } from "@/components/guides/GuideShell";
import { routes } from "@/lib/app/routes";
import { guideUi } from "@/lib/guides";
import { GUIDE_SLUGS, guideLanguages, isGuideLocale } from "@/lib/guides/slugs";
import { abs } from "@/lib/site";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isGuideLocale(lang)) return {};
  const { index, indexText } = guideUi(lang);
  const url = abs(routes.guides(lang));
  return {
    title: `${index} | Nuqta`,
    description: indexText,
    alternates: { canonical: url, languages: guideLanguages((l) => abs(routes.guides(l))) },
    openGraph: { type: "website", url, title: index, description: indexText, siteName: "Nuqta", locale: lang },
  };
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isGuideLocale(lang)) notFound();
  const ui = guideUi(lang);
  return (
    <GuideShell lang={lang}>
      <h1 className="mt-4 text-balance text-[30px] font-medium leading-[1.12] tracking-[-0.02em] lg:text-[40px]">{ui.index}</h1>
      <p className="mt-3 text-[17px] leading-relaxed text-ink-2">{ui.indexText}</p>
      <div className="mt-5"><GuideLinks lang={lang} slugs={GUIDE_SLUGS} withText /></div>
    </GuideShell>
  );
}
