import OpenAI from "openai";
import { Solar } from "lunar-javascript";
import { PAID_FAST_MODEL, aiOptions } from "@/lib/ai/models";
import { calculateMatch, type MatchCalc, type MatchElement } from "@/lib/match/match-engine";
import { CLASH, isHarmony } from "@/lib/newyear/newyear-engine";
import { DAY_MASTERS, dayMasterFromDate, type DayMasterProfile } from "./day-master";

/**
 * 글로벌(영어) 앱 유료 풀이 2종 — 연애 사주(love)·궁합(match).
 * 계산(근거)은 여기서 정하고, AI 는 그 계산을 Seol 말투 영어로 풀어 쓰기만 한다.
 * 성별은 받지 않는다(미국 손님 대상). 그래서 성별이 필요한 십성 배우자별은 쓰지 않고
 * 일지(배우자 자리)·도화·2027년 달별 합충만 본다.
 */

const YEAR = 2027;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ANIMAL: Record<string, string> = {
  子: "Rat", 丑: "Ox", 寅: "Tiger", 卯: "Rabbit", 辰: "Dragon", 巳: "Snake",
  午: "Horse", 未: "Goat", 申: "Monkey", 酉: "Rooster", 戌: "Dog", 亥: "Pig",
};
const BRANCH_ELEMENT: Record<string, string> = {
  子: "Water", 丑: "Earth", 寅: "Wood", 卯: "Wood", 辰: "Earth", 巳: "Fire",
  午: "Fire", 未: "Earth", 申: "Metal", 酉: "Metal", 戌: "Earth", 亥: "Water",
};
const STEM_ELEMENT: Record<string, string> = {
  甲: "Wood", 乙: "Wood", 丙: "Fire", 丁: "Fire", 戊: "Earth", 己: "Earth", 庚: "Metal", 辛: "Metal", 壬: "Water", 癸: "Water",
};
const KO_ELEMENT: Record<MatchElement, string> = { 목: "Wood", 화: "Fire", 토: "Earth", 금: "Metal", 수: "Water" };
/** 도화(복숭아꽃) — 삼합 무리별: 신자진→유, 인오술→묘, 사유축→오, 해묘미→자 */
const PEACH: Record<string, string> = {
  申: "酉", 子: "酉", 辰: "酉", 寅: "卯", 午: "卯", 戌: "卯", 巳: "午", 酉: "午", 丑: "午", 亥: "子", 卯: "子", 未: "子",
};

export type GlobalRelation = "crush" | "partner" | "ex";
export type LoveInput = { birthDate: string };
export type MatchInput = {
  me: { name: string; birthDate: string };
  them: { name: string; birthDate: string };
  relation: GlobalRelation;
};

export type LoveCalc = {
  dayMaster: DayMasterProfile;
  /** 배우자 자리(일지) */
  spousePalace: { animal: string; element: string };
  /** 사주에 도화가 있는지 */
  peachInChart: boolean;
  peachAnimal: string;
  missing: string[];
  bestMonths: { month: string; reason: "peach" | "harmony" }[];
  carefulMonths: string[];
};

function chartOf(birthDate: string) {
  const profile = dayMasterFromDate(birthDate);
  if (!profile) throw new Error("Please enter a valid birth date.");
  const [y, m, d] = birthDate.split("-").map(Number);
  const ec = Solar.fromYmdHms(y, m, d, 12, 0, 0).getLunar().getEightChar();
  ec.setSect(2);
  return { profile, ec };
}

export function calculateLove(input: LoveInput): LoveCalc {
  const { profile, ec } = chartOf(input.birthDate);
  const dayBranch = ec.getDayZhi();
  const branches = [ec.getYearZhi(), ec.getMonthZhi(), dayBranch];
  const peaches = new Set([PEACH[ec.getYearZhi()], PEACH[dayBranch]]);
  const chars = [ec.getYearGan(), ec.getYearZhi(), ec.getMonthGan(), ec.getMonthZhi(), ec.getDayGan(), dayBranch];
  const present = new Set(chars.map((c, i) => (i % 2 === 0 ? STEM_ELEMENT[c] : BRANCH_ELEMENT[c])));

  const bestMonths: LoveCalc["bestMonths"] = [];
  const carefulMonths: string[] = [];
  MONTHS.forEach((name, i) => {
    // 그 달 15일의 월지(절기 기준) — 신년운세 엔진과 같은 방법
    const mb = Solar.fromYmdHms(YEAR, i + 1, 15, 12, 0, 0).getLunar().getEightChar().getMonthZhi();
    // 충이 걸린 달은 도화 달이어도 "조심할 달"로만 둔다(같은 달이 두 번 나오지 않게)
    if (CLASH[dayBranch] === mb) carefulMonths.push(name);
    else if (peaches.has(mb)) bestMonths.push({ month: name, reason: "peach" });
    else if (isHarmony(mb, dayBranch)) bestMonths.push({ month: name, reason: "harmony" });
  });

  return {
    dayMaster: profile,
    spousePalace: { animal: ANIMAL[dayBranch], element: BRANCH_ELEMENT[dayBranch] },
    peachInChart: branches.some((b) => peaches.has(b)),
    peachAnimal: [...peaches].map((b) => ANIMAL[b]).join(" or "),
    missing: ["Wood", "Fire", "Earth", "Metal", "Water"].filter((e) => !present.has(e)),
    bestMonths,
    carefulMonths,
  };
}

export function calculateGlobalMatch(input: MatchInput): MatchCalc {
  // 궁합 계산은 한국판과 같은 엔진. 성별은 궁합 점수에 쓰이지 않아 고정값을 넣는다
  const person = (p: { name: string; birthDate: string }) => ({
    name: p.name,
    birthDate: p.birthDate,
    calendarType: "solar" as const,
    gender: "female" as const,
  });
  return calculateMatch(person(input.me), person(input.them));
}

// ───────────── AI 풀이 ─────────────

export type ReadingSection = { title: string; body: string };
export type LoveDetail = {
  opening: string;
  sections: ReadingSection[];
  months: { month: string; note: string; good: boolean }[];
  closing: string;
};
export type MatchDetail = { opening: string; sections: ReadingSection[]; closing: string };

const SEOL = `You are Seol, a Korean mudang (shaman) in her mid-20s who reads saju, the Korean Four Pillars of Destiny.
Voice: warm, witty, a little teasing, confident and specific. Talk straight to the reader as "you". Short sentences in plain modern American English.
Rules:
- Every claim must come from the computed facts given. Never invent pillars, stars, dates or numbers that are not in the facts.
- Name the saju reason in plain words (for example "your spouse palace sits on the Horse") so the reader sees why.
- Speak only to the reader. In a compatibility reading, talk about the other person in the third person, never to them.
- Be concrete and committed. No hedging, no "as an AI", no "I cannot predict", no "everyone is different".
- No fatalism ("you will never"), no medical, legal or money advice. Hard parts are things to watch, with what to do.
- No emoji, no em dashes.
- Reply with JSON only.`;

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" && v.trim() ? v.trim() : fallback;
}

async function askSeol(userContent: string, answerTokens: number): Promise<Record<string, unknown>> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY missing");
  const openai = new OpenAI({ apiKey });
  const completion = await openai.chat.completions.create({
    model: PAID_FAST_MODEL,
    messages: [
      { role: "system", content: SEOL },
      { role: "user", content: userContent },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(answerTokens, "none"),
  });
  try {
    return JSON.parse(completion.choices[0]?.message?.content ?? "") as Record<string, unknown>;
  } catch {
    throw new Error("Reading format was invalid.");
  }
}

function sections(raw: unknown, titles: string[]): ReadingSection[] {
  const arr = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
  return titles.map((title, i) => ({ title, body: str(arr[i]?.body) }));
}

const LOVE_TITLES = ["Who your chart falls for", "How you love", "The pattern that keeps repeating", `Your love in ${YEAR}`];

export function describeLove(c: LoveCalc): string {
  const dm = c.dayMaster;
  return [
    `Day Master: ${dm.name} (${dm.symbol}). Core nature: ${dm.you}`,
    `Spouse palace (day branch): the ${c.spousePalace.animal}, ${c.spousePalace.element} energy.`,
    `Peach Blossom (charm star) animal: ${c.peachAnimal}. ${c.peachInChart ? "It already sits in their birth chart: natural magnetism." : "It is not in their birth chart: their charm grows with familiarity, not at first glance."}`,
    `Missing elements in the chart: ${c.missing.length ? c.missing.join(", ") : "none, all five are present"}. A partner strong in a missing element feels like "home".`,
    `Best months for love in ${YEAR}: ${c.bestMonths.map((b) => `${b.month} (${b.reason === "peach" ? "Peach Blossom month, meeting and attraction" : "month harmonizes with the spouse palace, closeness and commitment"})`).join("; ") || "none stand out"}.`,
    `Careful months in ${YEAR}: ${c.carefulMonths.map((m) => `${m} (month clashes with the spouse palace, arguments or sudden distance)`).join("; ") || "none"}.`,
  ].join("\n");
}

export async function generateLove(c: LoveCalc): Promise<LoveDetail> {
  const months = [
    ...c.bestMonths.map((b) => ({ month: b.month, good: true })),
    ...c.carefulMonths.map((m) => ({ month: m, good: false })),
  ].sort((a, b) => MONTHS.indexOf(a.month) - MONTHS.indexOf(b.month));

  const raw = await askSeol(
    `Write a paid love reading from these computed facts.
${describeLove(c)}

JSON shape:
{"opening": "2 sentences, Seol greets them and names their Day Master",
 "sections": [${LOVE_TITLES.map((t) => `{"title": "${t}", "body": "90 to 130 words"}`).join(", ")}],
 "months": [${months.map((m) => `{"month": "${m.month}", "note": "one sentence on what to do that month"}`).join(", ")}],
 "closing": "1 to 2 sentences, Seol's parting advice"}`,
    2500,
  );

  const rawMonths = Array.isArray(raw.months) ? (raw.months as Record<string, unknown>[]) : [];
  return {
    opening: str(raw.opening, `So you're ${c.dayMaster.name}. Let's talk about your heart.`),
    sections: sections(raw.sections, LOVE_TITLES),
    months: months.map((m) => ({
      ...m,
      note: str(rawMonths.find((r) => r?.month === m.month)?.note),
    })),
    closing: str(raw.closing),
  };
}

const RELATION_LABEL: Record<GlobalRelation, string> = { crush: "a crush", partner: "their partner", ex: "their ex" };
const STEM_REL: Record<MatchCalc["stemRelation"], string> = {
  합: "Heavenly Stems combine: strong magnetic pull",
  상생: "elements feed each other: one helps the other grow",
  "같은 기운": "same element: they understand each other instantly but can compete",
  상극: "elements control each other: sparks, friction, and a lot to learn",
};
const BRANCH_REL: Record<"합" | "충" | "무난", string> = { 합: "combine", 충: "clash", 무난: "neutral" };
export const MATCH_GRADE: Record<MatchCalc["grade"], string> = {
  천생연분: "Fated match",
  좋음: "Strong match",
  보통: "Workable match",
  주의: "Handle with care",
};
export const MATCH_TITLES = ["Why you're drawn to each other", "Where you'll clash", "Can it last?", "What to do next"];

export function describeMatch(input: MatchInput, c: MatchCalc): string {
  // 이름을 비워 두면 AI 가 "Them" 을 이름처럼 쓴다 — 자연스러운 말로 대신
  const me = input.me.name || "the reader";
  const them = input.them.name || "their person";
  const a = DAY_MASTERS[dayMasterFromDate(input.me.birthDate)!.key];
  const b = DAY_MASTERS[dayMasterFromDate(input.them.birthDate)!.key];
  const complements = c.complements
    .map((x) => `${x.to === "a" ? them : me} brings ${KO_ELEMENT[x.element]} that ${x.to === "a" ? me : them} lacks`)
    .join("; ");
  return [
    `Relationship: the reader (${me}) is asking about ${RELATION_LABEL[input.relation]} (${them}).`,
    `Score: ${c.score}/100, ${MATCH_GRADE[c.grade]}.`,
    `${me}: ${a.name} (${a.symbol}). ${them}: ${b.name} (${b.symbol}).`,
    `Day Masters: ${STEM_REL[c.stemRelation]}.`,
    `Spouse palaces (day branches): ${BRANCH_REL[c.dayBranchRelation]}.`,
    `Zodiac animals (year branches): ${BRANCH_REL[c.zodiacRelation]}.`,
    `Element support: ${complements || "neither fills the other's missing element"}.`,
  ].join("\n");
}

export async function generateMatch(input: MatchInput, c: MatchCalc): Promise<MatchDetail> {
  const exNote = input.relation === "ex" ? "\nThe reader wants to know if getting back together could work. Be honest and kind." : "";
  const raw = await askSeol(
    `Write a paid compatibility reading from these computed facts.
${describeMatch(input, c)}${exNote}

JSON shape:
{"opening": "2 sentences, Seol reacts to this pair and the score",
 "sections": [${MATCH_TITLES.map((t) => `{"title": "${t}", "body": "90 to 130 words"}`).join(", ")}],
 "closing": "1 to 2 sentences, Seol's parting advice"}`,
    2000,
  );
  return {
    opening: str(raw.opening, `${c.score} out of 100. Let's see why.`),
    sections: sections(raw.sections, MATCH_TITLES),
    closing: str(raw.closing),
  };
}
