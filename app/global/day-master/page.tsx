import type { Metadata } from "next";
import Link from "next/link";
import { DAY_MASTERS } from "@/lib/global/day-master";
import { FAQ, PLAY_URL, SITE, STEM_ORDER, dayMasterFacts } from "./content";

const url = `${SITE}/global/day-master`;
const title = "The 10 Day Masters of Korean Saju: Find Yours by Birthday";
const description =
  "A plain-English guide to the 10 Day Masters (ilgan) of Korean saju, from Gap Wood to Gye Water: personality, love style and natural matches. Free Day Master lookup by birthday.";

export const metadata: Metadata = {
  title,
  description,
  robots: { index: true, follow: true },
  alternates: { canonical: url },
  openGraph: { title, description, url, locale: "en_US", type: "website", siteName: "Seol · Korean Saju" },
};

export default function DayMasterHub() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-[#07040f] px-5 py-10 text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <p className="text-xs uppercase tracking-[0.2em] text-amber-200/70">Korean saju guide</p>
      <h1 className="mt-2 text-3xl font-semibold">The 10 Day Masters</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-white/75">
        In Korean saju, everything starts from one character: the heavenly stem of the day you were born. It is called your Day
        Master. There are ten, two for each of the five elements.
      </p>
      <Link href="/global" className="mt-5 inline-block rounded-xl bg-amber-200 px-5 py-3 font-semibold text-[#1a0f05]">
        Find my Day Master
      </Link>

      <div className="mt-8 grid gap-3">
        {STEM_ORDER.map((k) => {
          const f = dayMasterFacts(k);
          return (
            <Link key={k} href={`/global/day-master/${k}`} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="font-semibold">
                {DAY_MASTERS[k].name} <span className="text-amber-100">{DAY_MASTERS[k].hanja}</span>
                <span className="ml-2 text-sm font-normal text-white/50">
                  {f.polarity} {f.element} · {DAY_MASTERS[k].symbol}
                </span>
              </p>
              <p className="mt-1 text-sm text-white/65">{DAY_MASTERS[k].you}</p>
            </Link>
          );
        })}
      </div>

      <section className="mt-10 space-y-5">
        <h2 className="text-lg font-semibold">Questions</h2>
        {FAQ.map((f) => (
          <div key={f.q}>
            <h3 className="font-semibold text-amber-200/90">{f.q}</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-white/75">{f.a}</p>
          </div>
        ))}
      </section>

      <p className="mt-10 text-xs text-white/40">
        Full love and compatibility readings are in the{" "}
        <a href={PLAY_URL} className="underline">
          Seol app on Google Play
        </a>
        . Saju is a cultural tradition for reflection, not a prediction of the future.
      </p>
    </main>
  );
}
