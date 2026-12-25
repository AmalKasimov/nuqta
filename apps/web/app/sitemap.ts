import type { MetadataRoute } from "next";
import { routes } from "@/lib/app/routes";
import { GUIDES_UPDATED, GUIDE_LOCALES, GUIDE_SLUGS, guideLanguages } from "@/lib/guides/slugs";
import { abs } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const app = [routes.home(), routes.find(), routes.cityMap(), routes.cameras(), routes.calc(), routes.count()].map((p) => ({ url: abs(p) }));
  const guides = [undefined, ...GUIDE_SLUGS].flatMap((slug) =>
    GUIDE_LOCALES.map((l) => ({
      url: abs(routes.guides(l, slug)),
      lastModified: GUIDES_UPDATED,
      alternates: { languages: guideLanguages((x) => abs(routes.guides(x, slug))) },
    })),
  );
  return [...app, ...guides];
}
