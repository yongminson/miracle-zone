import type { KakaoMindLine, KakaoMindMetric } from "./kakao-mind-types";

/**
 * 카톡 속마음 — 받아 적은 대화로 계산하는 지표 (2026-12-08 개선).
 * AI 의 감상이 아니라 숫자다: 누가 더 많이·길게 말했나, 질문, ㅋㅋ·이모티콘, 답장 간격, 먼저 말 건 쪽.
 * 문장(note)도 계산 규칙으로 만든다 — 같은 대화면 늘 같은 결과.
 */

/** 이보다 짧으면 "대화가 짧아요" — 결제 버튼 위에 먼저 알린다 */
export const SHORT_CHAT_LINES = 8;
export const SHORT_CHAT_PARTNER_LINES = 3;

const QUESTION_END = /(니|냐|까|나요|래|어때|뭐해|했어|있어|할래|줄래|거야|지)$/;
const LAUGH_RE = /ㅋ{2,}|ㅎ{2,}|ㅠ{1,}|ㅜ{2,}|이모티콘|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

function lettersOf(text: string): number {
  return text.replace(/\s+/g, "").length;
}

function isQuestion(text: string): boolean {
  const t = text.trim().replace(/[.!~…ㅎㅋㅠㅜ\s]+$/u, "");
  return text.includes("?") || QUESTION_END.test(t);
}

function laughs(text: string): number {
  return (text.match(LAUGH_RE) ?? []).length;
}

/** "오후 3:12" · "오전 11:02" · "15:12" → 하루 안의 분. 못 읽으면 null */
export function parseChatTime(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.match(/(오전|오후)?\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = Number(m[2]);
  const min = Number(m[3]);
  if (h > 23 || min > 59) return null;
  if (m[1] === "오후" && h < 12) h += 12;
  if (m[1] === "오전" && h === 12) h = 0;
  return h * 60 + min;
}

function formatGap(minutes: number): string {
  if (minutes < 1) return "1분 안";
  if (minutes < 60) return `${Math.round(minutes)}분`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

/** 말이 바뀔 때(나→상대, 상대→나) 시간 차이로 보는 평균 답장 간격 */
function replyGaps(lines: KakaoMindLine[]): { partner: number[]; me: number[] } {
  const out = { partner: [] as number[], me: [] as number[] };
  for (let i = 1; i < lines.length; i += 1) {
    const prev = lines[i - 1];
    const cur = lines[i];
    if (prev.who === cur.who) continue;
    const a = parseChatTime(prev.time);
    const b = parseChatTime(cur.time);
    if (a === null || b === null) continue;
    const gap = b - a;
    // 날짜가 넘어가거나 순서가 꼬인 건 빼고(음수·12시간 넘음) 센다
    if (gap < 0 || gap > 12 * 60) continue;
    out[cur.who].push(gap);
  }
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function isShortChat(lines: KakaoMindLine[]): boolean {
  return lines.length < SHORT_CHAT_LINES || lines.filter((l) => l.who === "partner").length < SHORT_CHAT_PARTNER_LINES;
}

export function computeKakaoMetrics(lines: KakaoMindLine[]): KakaoMindMetric[] {
  const p = lines.filter((l) => l.who === "partner");
  const m = lines.filter((l) => l.who === "me");
  if (!p.length || !m.length) return [];
  const metrics: KakaoMindMetric[] = [];

  // 1) 말한 양
  const ratio = p.length / m.length;
  metrics.push({
    key: "count",
    label: "보낸 말풍선",
    partner: `${p.length}개`,
    me: `${m.length}개`,
    note:
      ratio >= 1.25
        ? "상대가 더 많이 보냈어요 — 대화를 이어 가려는 쪽은 상대예요."
        : ratio <= 0.8
          ? "내가 더 많이 보냈어요 — 지금은 내가 대화를 끌고 가는 중이에요."
          : "주고받는 양이 비슷해요 — 한쪽만 애쓰는 대화는 아니에요.",
  });

  // 2) 질문
  const pq = p.filter((l) => isQuestion(l.text)).length;
  const mq = m.filter((l) => isQuestion(l.text)).length;
  metrics.push({
    key: "question",
    label: "질문",
    partner: `${pq}번`,
    me: `${mq}번`,
    note:
      pq === 0
        ? "상대가 묻는 말이 없어요 — 나에 대한 궁금증은 아직 잘 안 보여요."
        : pq >= mq
          ? `상대가 ${pq}번 물었어요 — 나에 대해 궁금해한다는 신호예요.`
          : `상대도 ${pq}번 물었지만, 묻는 쪽은 주로 나예요.`,
  });

  // 3) 말 길이
  const pl = avg(p.map((l) => lettersOf(l.text)));
  const ml = avg(m.map((l) => lettersOf(l.text)));
  metrics.push({
    key: "length",
    label: "말풍선 평균 길이",
    partner: `${Math.round(pl)}자`,
    me: `${Math.round(ml)}자`,
    note:
      pl < 6 && ml >= pl * 1.8
        ? "상대 답이 짧은 편이에요 — 바쁘거나, 대화에 힘을 덜 싣는 중일 수 있어요."
        : pl >= ml * 1.3
          ? "상대가 더 길게 써요 — 성의 있게 답하고 있어요."
          : "길이는 비슷해요 — 말투의 온도는 아래 내용에서 봐요.",
  });

  // 4) ㅋㅋ·이모티콘
  const pLaugh = p.reduce((n, l) => n + laughs(l.text), 0);
  const mLaugh = m.reduce((n, l) => n + laughs(l.text), 0);
  metrics.push({
    key: "laugh",
    label: "ㅋㅋ·ㅠㅠ·이모티콘",
    partner: `${pLaugh}번`,
    me: `${mLaugh}번`,
    note:
      pLaugh === 0 && mLaugh === 0
        ? "둘 다 감정 표현이 거의 없어요 — 대화 분위기가 딱딱하거나 진지한 편이에요."
        : pLaugh >= mLaugh
          ? "상대가 감정 표현을 더 써요 — 말투가 편하고 가벼워요."
          : "감정 표현은 내가 더 많아요 — 상대는 표현을 아끼는 편이에요.",
  });

  // 5) 답장 간격(시간이 보일 때만)
  const gaps = replyGaps(lines);
  if (gaps.partner.length && gaps.me.length) {
    const pg = avg(gaps.partner);
    const mg = avg(gaps.me);
    metrics.push({
      key: "gap",
      label: "평균 답장 간격",
      partner: formatGap(pg),
      me: formatGap(mg),
      note:
        pg <= 5
          ? "상대 답장이 빨라요 — 대화에 바로바로 반응하고 있어요."
          : pg > mg * 2 && pg > 30
            ? "상대 답장이 나보다 꽤 늦어요 — 바쁜 건지, 우선순위가 밀린 건지 아래 내용과 함께 봐요."
            : "답장 속도는 무난해요.",
    });
  }

  // 6) 시작·끝
  const first = lines[0].who;
  const last = lines[lines.length - 1].who;
  metrics.push({
    key: "flow",
    label: "먼저 말 건 쪽 · 마지막 말",
    partner: [first === "partner" ? "먼저" : "", last === "partner" ? "마지막" : ""].filter(Boolean).join(" · ") || "-",
    me: [first === "me" ? "먼저" : "", last === "me" ? "마지막" : ""].filter(Boolean).join(" · ") || "-",
    note:
      last === "me"
        ? "캡처는 내 말로 끝나요 — 지금은 상대 답을 기다리는 차례예요."
        : "캡처는 상대 말로 끝나요 — 지금 답장할 차례는 나예요.",
  });

  return metrics;
}

/** 받아 적은 대화와 비교할 때 띄어쓰기·문장부호·따옴표 차이는 무시한다 */
export function normalizeQuote(text: string): string {
  return text.replace(/[\s"'“”‘’.,!?~…·ㆍ()\[\]]/g, "").toLowerCase();
}

/** 결정적 멘트가 받아 적은 대화에 실제로 있는지 — 있으면 그 줄의 화자를 돌려준다 */
export function findQuoteSpeaker(quote: string, lines: KakaoMindLine[]): KakaoMindLine["who"] | null {
  const q = normalizeQuote(quote);
  if (q.length < 2) return null;
  for (const line of lines) {
    const t = normalizeQuote(line.text);
    if (t.includes(q) || (q.length >= 8 && q.includes(t) && t.length >= q.length * 0.7)) return line.who;
  }
  return null;
}
