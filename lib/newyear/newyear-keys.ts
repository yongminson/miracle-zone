import type { NewYearGender, NewYearMonth, NewYearResult } from "./newyear-types";

/**
 * 신년운세 "핵심 달" — 결제 전 미리보기(가린 채로)와 결제 후 풀이(공개)가 같이 쓴다. (2026-11-12)
 *
 * 무료 결과에는 달마다 점수·한 줄만 보이고 그 달의 십성은 보이지 않는다.
 * 여기서는 그 십성과 일지 합으로 달을 주제별로 고른다. 지어낸 값이 아니라 계산값이다.
 * - 돈: 재성(정재·편재) 달. 없으면 식상(식신·상관 — 재능·활동이 돈이 되는 흐름) 달.
 * - 인연: 일지(배우자 자리)와 합이 드는 달 + 배우자 별(여성 관성, 남성 재성) 달.
 * - 일·이동: 관성(정관·편관 — 직장·평가) 달 + 일지와 충이 드는 달(이동·변동).
 * 각 주제는 점수 높은 순으로 최대 2달. 미리보기에서 약속한 달은 유료 풀이 프롬프트에도 그대로 넣어 반드시 다룬다.
 */

export type NewYearKeyTopic = "money" | "love" | "work";

export type NewYearKeyMonths = Record<NewYearKeyTopic, number[]>;

const WEALTH = ["정재", "편재"];
const OUTPUT = ["식신", "상관"];
const OFFICER = ["정관", "편관"];

// 예전(12/3 이전) 결과는 relation 이 없어 달 한 줄의 문구로 일지 합·충을 알아봤다 — 그런 결과에만 쓰는 대비책
export const HARMONY_MARK = "사람 운이 따라";
export const CLASH_MARK = "이동·변동";

/** 일지와 합인 달인가 — 엔진 계산값(relation)을 먼저 본다. 문구가 바뀌어도 핵심 달이 흔들리지 않게(12/3) */
export function isHarmonyMonth(m: NewYearMonth): boolean {
  return m.relation !== undefined ? m.relation === "harmony" : m.line.includes(HARMONY_MARK);
}
/** 일지와 충인 달인가 */
export function isClashMonth(m: NewYearMonth): boolean {
  return m.relation !== undefined ? m.relation === "clash" : m.line.includes(CLASH_MARK);
}

function pick(months: NewYearMonth[], test: (m: NewYearMonth) => boolean, limit = 2): number[] {
  return months
    .filter(test)
    .sort((a, b) => b.score - a.score || a.month - b.month)
    .slice(0, limit)
    .map((m) => m.month)
    .sort((a, b) => a - b);
}

export function newYearKeyMonths(result: NewYearResult, gender: NewYearGender): NewYearKeyMonths {
  const months = result.months;
  let money = pick(months, (m) => WEALTH.includes(m.tenGod));
  if (money.length === 0) money = pick(months, (m) => OUTPUT.includes(m.tenGod));

  const spouseStar = gender === "female" ? OFFICER : WEALTH;
  // 일지 합을 먼저, 그다음 배우자 별
  const harmony = pick(months, isHarmonyMonth);
  const love = harmony.length >= 2
    ? harmony
    : [...harmony, ...pick(months, (m) => spouseStar.includes(m.tenGod) && !harmony.includes(m.month), 2 - harmony.length)].sort((a, b) => a - b);

  const officer = pick(months, (m) => OFFICER.includes(m.tenGod));
  const work = officer.length >= 2
    ? officer
    : [...officer, ...pick(months, (m) => isClashMonth(m) && !officer.includes(m.month), 2 - officer.length)].sort((a, b) => a - b);

  return { money, love, work };
}

export const KEY_TOPIC_LABEL: Record<NewYearKeyTopic, { emoji: string; title: string; hint: string }> = {
  money: { emoji: "💰", title: "돈이 움직이는 달", hint: "들어오는 돈을 잡고, 새는 돈을 막을 달" },
  love: { emoji: "💞", title: "인연·사람 운이 열리는 달", hint: "새 인연, 고백, 화해가 잘 풀리는 달" },
  work: { emoji: "💼", title: "일·이동 신호가 오는 달", hint: "이직·평가·이사 같은 변화가 오는 달" },
};

/** 유료 풀이 프롬프트에 넣는 문장 — 화면에서 보여 주는 핵심 달과 반드시 같아야 한다 */
export function keyMonthsForPrompt(keys: NewYearKeyMonths, caution: number[] = []): string {
  const line = (topic: NewYearKeyTopic) => {
    if (!keys[topic].length) return `${KEY_TOPIC_LABEL[topic].title}: 없음`;
    const overlap = keys[topic].filter((m) => caution.includes(m));
    return `${KEY_TOPIC_LABEL[topic].title}: ${keys[topic].join(", ")}월${overlap.length ? ` (${overlap.join(", ")}월은 조심할 달과 겹침)` : ""}`;
  };
  return [line("money"), line("love"), line("work")].join("\n");
}

/**
 * 영역 풀이(재물·연애·직장)의 달을 핵심 달 계산값에 맞춘다 (12/17 오너 지적: 핵심 달 표 2·3월 vs 재물 풀이 2·10월).
 * AI 에게 다시 쓰게 해도 어긋날 때가 있어, 보여 주기 직전에 계산으로 정리한다(옛 주문에 저장된 풀이도 같이 고쳐진다).
 * - summary·doThis 에서 그 영역 핵심 달·조심할 달이 아닌 달을 말하는 문장은 뺀다.
 * - 남은 글이 핵심 달을 다 말하지 않으면 계산값 한 문장을 맨 앞에 붙인다. 조심할 달과 겹치는 달은 "무리하지 말 것"을 같이 적는다.
 * - avoid 는 조심할 달을 짚는 칸이라 조심할 달·핵심 달이 아닌 달을 말하는 문장만 뺀다.
 */
// 정규식 lookbehind((?<=, (?<!)는 iOS 16.4 미만에서 파일 전체가 멈춰 화면 코드에 쓰지 않는다
const MONTH_RE = /(1[0-2]|[1-9])월/g;
const AREA_TOPICS: Record<string, NewYearKeyTopic> = { money: "money", love: "love", work: "work" };

function monthsIn(s: string): number[] {
  return [...s.matchAll(MONTH_RE)].map((m) => Number(m[1]));
}

/** 허용한 달만 말하는 문장만 남긴다 */
function keepSentences(text: string, allowed: number[]): string {
  return text
    .replace(/([.!?。])\s+/g, "$1\u0000")
    .split("\u0000")
    .filter((s) => monthsIn(s).every((m) => allowed.includes(m)))
    .join(" ")
    .trim();
}

/** 핵심 달 한 문장 — 조심할 달과 겹치면 한 문장 안에서 같이 설명 */
export function keyMonthsSentence(topic: NewYearKeyTopic, months: number[], caution: number[]): string {
  const overlap = months.filter((m) => caution.includes(m));
  const base = `${KEY_TOPIC_LABEL[topic].title}은 ${months.join("·")}월입니다.`;
  return overlap.length
    ? `${base.slice(0, -1)}만, ${overlap.join("·")}월은 조심할 달과 겹쳐 신호는 오지만 무리하지 않는 게 좋습니다.`
    : base;
}

/** 한 문장짜리 칸(할 일·피할 일)에서 문장을 다 뺐을 때 — 달 표현만 지운다("6월에는 감정적으로…" → "감정적으로…") */
function dropMonthWords(text: string): string {
  return text.replace(/(1[0-2]|[1-9])월(에는|에도|에|은|는|과|와|·|,)?\s*/g, "").trim();
}

export function alignAreasToKeyMonths<A extends { key: string; summary: string; doThis: string; avoid: string }>(
  areas: A[],
  keys: NewYearKeyMonths,
  caution: number[],
): A[] {
  return areas.map((area) => {
    const topic = AREA_TOPICS[area.key];
    if (!topic || keys[topic].length === 0) return area;
    const allowed = [...keys[topic], ...caution];
    let summary = keepSentences(area.summary, allowed);
    const doThis = keepSentences(area.doThis, allowed) || dropMonthWords(area.doThis);
    const avoid = keepSentences(area.avoid, allowed) || dropMonthWords(area.avoid);
    // 핵심 달을 다 말하지 않았으면(문장을 뺀 경우 포함) 계산값 한 문장을 앞에, 다 말했는데 조심할 달과 겹치면 그 설명만 뒤에 붙인다
    const said = monthsIn(`${summary} ${doThis}`);
    const allSaid = keys[topic].every((m) => said.includes(m));
    const overlaps = keys[topic].some((m) => caution.includes(m));
    if (!allSaid) summary = `${keyMonthsSentence(topic, keys[topic], caution)} ${summary}`.trim();
    else if (overlaps) {
      const overlap = keys[topic].filter((m) => caution.includes(m));
      summary = `${summary} ${overlap.join("·")}월은 조심할 달과 겹쳐, 신호는 오지만 무리하지 않는 게 좋습니다.`.trim();
    }
    return { ...area, summary, doThis, avoid };
  });
}
