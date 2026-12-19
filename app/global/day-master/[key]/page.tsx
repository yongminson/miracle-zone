import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DAY_MASTERS, type StemKey } from "@/lib/global/day-master";
import { SITE, STEM_ORDER, dayMasterFacts } from "../content";

export function generateStaticParams() {
  return STEM_ORDER.map((key) => ({ key }));
}

type Props = { params: Promise<{ key: string }> };

function find(key: string) {
  return (STEM_ORDER as string[]).includes(key) ? dayMasterFacts(key as StemKey) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const f = find((await params).key);
  if (!f) return {};
  const p = f.profile;
  const url = `${SITE}/global/day-master/${p.key}`;
  const title = `${p.name} (${p.hanja}) Day Master: ${p.symbol} | Korean Saju`;
  const description = `${p.name} is the ${f.polarity} ${f.element} Day Master in Korean saju. Personality, love style, shadow side and best match (${f.partner.name}).`;
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { title, description, url, locale: "en_US", type: "article", siteName: "Seol · Korean Saju" },
  };
}

export default async function DayMasterPage({ params }: Props) {
  const f = find((await params).key);
  if (!f) notFound();
  const { profile: p, partner, sibling } = f;
  const url = `${SITE}/global/day-master/${p.key}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${p.name} (${p.hanja}) Day Master in Korean Saju`,
    description: `${p.symbol}. ${p.you}`,
    inLanguage: "en",
    url,
    author: { "@type": "Organization", name: "YM Studio" },
    publisher: { "@type": "Organization", name: "YM Studio" },
  };

  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-[#07040f] px-5 py-10 text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav className="mb-6 text-xs text-white/50">
        <Link href="/global/day-master" className="underline">The 10 Day Masters</Link>
      </nav>
      <p className="text-xs uppercase tracking-[0.2em] text-amber-200/70">
        Korean saju · {f.polarity} {f.element}
      </p>
      <h1 className="mt-2 text-3xl font-semibold">
        {p.name} <span className="text-amber-100">{p.hanja}</span>
      </h1>
      <p className="mt-1 text-lg text-amber-100/80">{p.symbol}</p>

      <section className="mt-8 space-y-6 text-[15px] leading-relaxed text-white/85">
        <div>
          <h2 className="mb-1 text-base font-semibold text-amber-200">Personality</h2>
          <p>{p.you}</p>
        </div>
        <div>
          <h2 className="mb-1 text-base font-semibold text-amber-200">In love</h2>
          <p>{p.love}</p>
        </div>
        <div>
          <h2 className="mb-1 text-base font-semibold text-amber-200">Shadow side</h2>
          <p>{p.shadow}</p>
        </div>
        <div>
          <h2 className="mb-1 text-base font-semibold text-amber-200">The saju behind it</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              {p.name} is the {f.polarity.toLowerCase()} side of {f.element}. Its {f.polarity === "Yang" ? "yin" : "yang"} twin is{" "}
              <Link className="underline" href={`/global/day-master/${sibling.key}`}>{sibling.name}</Link>.
            </li>
            <li>{f.fedBy} feeds {f.element}, so people and seasons strong in {f.fedBy} tend to support this Day Master.</li>
            <li>{f.element} feeds {f.feeds}: this is where {p.name} spends energy, through work, care and expression.</li>
            <li>{f.element} controls {f.controls}, the element saju links to what this Day Master manages and earns.</li>
            <li>
              Natural match: {p.hanja} combines with {partner.hanja}, so{" "}
              <Link className="underline" href={`/global/day-master/${partner.key}`}>{partner.name}</Link> ({partner.symbol}) feels a strong pull toward {p.name}.
            </li>
          </ul>
        </div>
      </section>

      <div className="mt-10 rounded-2xl border border-amber-200/30 bg-amber-100/5 p-5 text-center">
        <p className="text-sm text-white/80">Not sure which Day Master you are? Your birthday is enough.</p>
        <Link href="/global" className="mt-3 inline-block rounded-xl bg-amber-200 px-5 py-3 font-semibold text-[#1a0f05]">
          Find my Day Master
        </Link>
      </div>

      <section className="mt-10">
        <h2 className="mb-3 text-sm font-semibold text-white/60">All 10 Day Masters</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {STEM_ORDER.filter((k) => k !== p.key).map((k) => (
            <Link key={k} href={`/global/day-master/${k}`} className="rounded-full border border-white/15 px-3 py-1 text-white/70">
              {DAY_MASTERS[k].name}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
