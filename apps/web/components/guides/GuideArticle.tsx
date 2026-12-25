import type { ReactNode } from "react";
import { routes } from "@/lib/app/routes";
import { CTA_HREF, EXAMPLE, exampleResult, fill, fmtDate, guideCta, guideSource, guideUi, getGuide, num, rentTable, type Guide } from "@/lib/guides";
import { GUIDES_UPDATED, GUIDE_SLUGS, type GuideSlug } from "@/lib/guides/slugs";
import type { AppLocale } from "@/lib/i18n-locale";

const H2 = "text-[22px] font-bold leading-tight lg:text-[24px]";
const BODY = "text-[17px] leading-relaxed";

export function GuideArticle({ lang, slug, guide }: { lang: AppLocale; slug: GuideSlug; guide: Guide }) {
  const ui = guideUi(lang);
  const cta = guideCta(lang, guide.cta);
  return (
    <article>
      <a href={routes.guides(lang)} className="inline-flex min-h-11 items-center text-[15px] font-medium text-accent-ink">{ui.all}</a>
      <h1 className="mt-1 text-balance text-[30px] font-medium leading-[1.12] tracking-[-0.02em] lg:text-[40px]">{guide.title}</h1>
      <p className="mt-3 text-[15px] text-ink-2">
        {ui.author}. <time dateTime={GUIDES_UPDATED}>{fill(ui.updated, { date: fmtDate(GUIDES_UPDATED, lang) })}</time>
      </p>
      <section className="nq-panel mt-6 p-5">
        <h2 className="text-[15px] font-bold text-accent-ink">{ui.answer}</h2>
        <p className={`mt-1.5 ${BODY}`}>{guide.answer}</p>
      </section>
      {guide.sections.map((s) => (
        <section key={s.h} className="mt-9">
          <h2 className={H2}>{s.h}</h2>
          {s.table === "rent" && <RentTable lang={lang} />}
          {s.table === "calc" && <CalcTable lang={lang} />}
          {s.p?.map((x) => <p key={x} className={`mt-3 ${BODY}`}>{x}</p>)}
          {s.steps && <ol className={`mt-3 flex list-decimal flex-col gap-2 pl-6 marker:text-ink-2 ${BODY}`}>{s.steps.map((x) => <li key={x} className="pl-1">{x}</li>)}</ol>}
          {s.list && <ul className={`mt-3 flex list-disc flex-col gap-2 pl-6 marker:text-ink-3 ${BODY}`}>{s.list.map((x) => <li key={x} className="pl-1">{x}</li>)}</ul>}
        </section>
      ))}
      <section className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-accent-soft p-5">
        <p className="max-w-[40ch] text-[17px] leading-snug">{cta.text}</p>
        <a href={CTA_HREF[guide.cta]} className="inline-flex h-12 items-center rounded-pill bg-ink px-6 text-[16px] font-medium text-on-accent hover:bg-ink-hover">{cta.go}</a>
      </section>
      <section className="mt-10">
        <h2 className={H2}>{ui.faq}</h2>
        {guide.faq.map(({ q, a }) => (
          <div key={q} className="mt-5">
            <h3 className="text-[17px] font-bold leading-snug">{q}</h3>
            <p className={`mt-1 ${BODY}`}>{a}</p>
          </div>
        ))}
      </section>
      {guide.sources.length > 0 && (
        <section className="mt-10 text-[15px] leading-relaxed">
          <h2 className="text-[18px] font-bold">{ui.sources}</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {guide.sources.map((k) => {
              const { title, url } = guideSource(lang, k);
              return <li key={k}><a href={url} rel="noopener" className="break-words text-accent-ink underline underline-offset-2">{title}</a></li>;
            })}
          </ul>
          <p className="mt-3 text-ink-2">{ui.note}</p>
        </section>
      )}
      <nav aria-label={ui.more} className="mt-10">
        <h2 className="text-[18px] font-bold">{ui.more}</h2>
        <GuideLinks lang={lang} slugs={GUIDE_SLUGS.filter((x) => x !== slug)} />
      </nav>
    </article>
  );
}

export function GuideLinks({ lang, slugs, withText }: { lang: AppLocale; slugs: readonly GuideSlug[]; withText?: boolean }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {slugs.map((x) => {
        const g = getGuide(lang, x);
        return (
          <li key={x}>
            <a href={routes.guides(lang, x)} className="group block py-3.5">
              <span className="text-[17px] font-medium leading-snug group-hover:text-accent-ink">{g.short}</span>
              {withText && <span className="mt-1 block text-[15px] leading-snug text-ink-2">{g.description}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

const TH = "py-2.5 pr-3 text-left text-[14px] font-medium text-ink-2 align-bottom";
const TD = "py-2.5 pr-3 tabular-nums";
function Table({ head, rows, caption }: { head: string[]; rows: string[][]; caption: ReactNode }) {
  return (
    <table className="mt-4 w-full border-collapse text-[16px]">
      <caption className="caption-bottom pt-3 text-left text-[14px] leading-snug text-ink-2">{caption}</caption>
      <thead><tr className="border-b border-line">{head.map((h) => <th key={h} scope="col" className={TH}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(([name, ...cells]) => (
          <tr key={name} className="border-b border-line">
            <th scope="row" className={`${TD} text-left font-medium`}>{name}</th>
            {cells.map((c, i) => <td key={i} className={TD}>{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RentTable({ lang }: { lang: AppLocale }) {
  const ui = guideUi(lang).rent;
  const t = rentTable(lang);
  return (
    <Table
      head={[ui.district, ui.median, ui.range, ui.n]}
      rows={[t.city, ...t.rows].map((r) => [r.name, r.median, r.range, r.n])}
      caption={fill(ui.caption, { date: t.date, min: t.min })}
    />
  );
}

function CalcTable({ lang }: { lang: AppLocale }) {
  const ui = guideUi(lang).calc;
  const r = exampleResult();
  const sum = (n: number) => fill(ui.sum, { n: num(n, lang) });
  return (
    <Table
      head={[ui.row, ui.value]}
      rows={[
        [ui.check, sum(EXAMPLE.check)], [ui.cost, `${EXAMPLE.costPct}%`], [ui.tax, `${EXAMPLE.taxPct}%`], [ui.per, sum(r.perCheck)],
        [ui.rent, sum(EXAMPLE.rent)], [ui.staff, sum(EXAMPLE.staff)], [ui.other, sum(EXAMPLE.other)], [ui.days, String(EXAMPLE.daysOpen)],
        [ui.need, num(r.checksPerDay, lang)],
      ]}
      caption={ui.caption}
    />
  );
}
