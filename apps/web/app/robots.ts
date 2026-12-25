import type { MetadataRoute } from "next";
import { abs } from "@/lib/site";

// Открыто всем, включая поисковых ботов нейросетей. Закрыты личные экраны, ссылки-паспорта и служебное.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/p/", "/t/", "/my", "/profile", "/chat", "/order/", "/measurements/", "/passports/", "/ds", "/_ds"] },
    sitemap: abs("/sitemap.xml"),
  };
}
