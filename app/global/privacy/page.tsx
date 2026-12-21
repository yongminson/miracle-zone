import type { Metadata } from "next";

// Seol 앱(Play 등록정보)의 개인정보처리방침 — 실제 동작과 맞출 것: 무료 일간 카드는 생일 저장 안 함,
// 유료 풀이는 product_orders 에 입력(생일·이름·관계)과 풀이를 저장, 분석은 user_events(무작위 기기 ID)
export const metadata: Metadata = {
  title: "Privacy Policy · Seol: Korean Saju Reading",
  description: "How the Seol app collects, uses and protects your information.",
  robots: { index: true, follow: true },
  alternates: { canonical: "https://saju.ymstudio.co.kr/global/privacy" },
};

const S = "mb-1 mt-8 text-base font-semibold text-amber-200";

export default function SeolPrivacy() {
  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-[#07040f] px-5 py-10 text-[15px] leading-relaxed text-white/80">
      <h1 className="text-2xl font-semibold text-white">Privacy Policy</h1>
      <p className="mt-1 text-sm text-white/50">Seol: Korean Saju Reading · Effective December 20, 2026</p>
      <p className="mt-6">
        Seol is operated by YM Studio (&quot;we&quot;). This policy explains what we collect when you use the Seol app and the
        Seol pages at saju.ymstudio.co.kr/global, and how we use it. There is no sign-up and no account.
      </p>

      <h2 className={S}>What we collect</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <b className="text-white">Free Day Master, Four Pillars &amp; Daily Whisper:</b> your birth date, optional birth time,
          first name, quiz selections (including who you are attracted to) and optional short note are saved only in your device&apos;s local storage for convenience and sent to
          our server to compute your chart and daily reading. To write your free preview, your chart, first name, quiz selections and
          note are also sent to OpenAI. We do not store them on our server, except that your love status and question choices are
          recorded as a usage event (see below).
        </li>
        <li>
          <b className="text-white">Paid readings &amp; My Readings Vault:</b> the birth date, optional birth time, first name,
          who you are attracted to, love/career focus or short note, partner details (when provided), the 5-chapter reading we generate, and a Google Play
          purchase token. We keep these so you can reopen a reading you paid for without paying again.
        </li>
        <li>
          <b className="text-white">Usage events:</b> which screens and buttons are used (for example &quot;story finished&quot; or
          &quot;reading purchased&quot;) and your love status and question choices, with a random ID stored on your device. This ID is not linked to your name, email or
          advertising ID.
        </li>
        <li>We do not collect your email, phone number, location, contacts, photos or advertising ID.</li>
      </ul>

      <h2 className={S}>How we use it</h2>
      <p>To calculate and write your reading, to confirm your purchase with Google Play, to let you reopen readings, and to
        understand which parts of the app work. We do not sell your information and we do not show ads.</p>

      <h2 className={S}>Service providers</h2>
      <p>
        We use Google Play for payments, Vercel for hosting, Supabase for our database, and OpenAI to write the reading text from
        the chart we calculate. They process data only to provide these services to us. Data may be processed in the United
        States, South Korea and other countries where these providers operate. All data is sent over encrypted connections
        (HTTPS).
      </p>

      <h2 className={S}>How long we keep it</h2>
      <p>Paid reading records are kept for up to 5 years for re-access and transaction records, unless you ask us to delete
        them sooner. Usage events are kept for up to 2 years.</p>

      <h2 className={S}>Your choices</h2>
      <p>
        To delete your reading records, email us with the purchase date and product name (or your Google Play order number), and
        we will delete them within 30 days. Purchase records that Google Play keeps are covered by Google&apos;s privacy policy.
      </p>

      <h2 className={S}>Children</h2>
      <p>Seol is intended for adults (18+) and is not directed to children under 13. We do not knowingly collect information
        from children.</p>

      <h2 className={S}>About the readings</h2>
      <p>Saju is a cultural tradition for reflection and entertainment. Readings are not professional, medical, legal or
        financial advice and do not predict the future.</p>

      <h2 className={S}>Contact</h2>
      <p>YM Studio · support@ymstudio.co.kr</p>
      <p className="mt-2 text-sm text-white/50">We will post any changes to this policy on this page.</p>
    </main>
  );
}
