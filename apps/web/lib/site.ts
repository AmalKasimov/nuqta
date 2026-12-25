// Адрес сайта для canonical, карты сайта и разметки. При переезде на свой домен меняется одна переменная.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://nuqta-backend.vercel.app").replace(/\/+$/, "");
export const abs = (path: string) => `${SITE_URL}${path}`;
