import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideArticle } from "@/components/guides/GuideArticle";
import { GuideShell } from "@/components/guides/GuideShell";
import { JsonLd } from "@/components/guides/JsonLd";
import { routes } from "@/lib/app/routes";
import { getGuide, guideUi } from "@/lib/guides";
import { GUIDES_UPDATED, guideLanguages, isGuideLocale, isGuideSlug } from "@/lib/guides/slugs";
import { SITE_URL, abs } from "@/lib/site";

type Props = { params: Promise<{ lang: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isGuideLocale(lang) || !isGuideSlug(slug)) return {};
  const g = getGuide(lang, slug);
  const url = abs(routes.guides(lang, slug));
  return {
    title: `${g.title} | Nuqta`,
    description: g.description,
    alternates: { canonical: url, languages: guideLanguages((l) => abs(routes.guides(l, slug))) },
    openGraph: { type: "article", url, title: g.title, description: g.description, siteName: "Nuqta", locale: lang, modifiedTime: GUIDES_UPDATED },
  };
}

export default async function Page({ params }: Props) {
  const { lang, slug } = await params;
  if (!isGuideLocale(lang) || !isGuideSlug(slug)) notFound();
  const g = getGuide(lang, slug);
  const ui = guideUi(lang);
  const url = abs(routes.guides(lang, slug));
  const org = { "@type": "Organization", name: "Nuqta", url: SITE_URL };
  return (
    <GuideShell lang={lang} slug={slug}>
      <JsonLd data={{
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "Article", headline: g.title, description: g.description, inLanguage: lang, dateModified: GUIDES_UPDATED, datePublished: "2026-12-25", mainEntityOfPage: url, author: org, publisher: org },
          { "@type": "FAQPage", inLanguage: lang, mainEntity: g.faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
          { "@type": "BreadcrumbList", itemListElement: [[ui.index, abs(routes.guides(lang))], [g.short, url]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) },
        ],
      }} />
      <GuideArticle lang={lang} slug={slug} guide={g} />
    </GuideShell>
  );
}
