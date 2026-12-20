import OpenAI from "openai";
import { Solar } from "lunar-javascript";
import { PAID_FAST_MODEL, aiOptions } from "@/lib/ai/models";
import { calculateMatch, type MatchCalc, type MatchElement } from "@/lib/match/match-engine";
import { CLASH, isHarmony } from "@/lib/newyear/newyear-engine";
import {
  DAY_MASTERS,
  calculateFourPillars,
  dayMasterFromDate,
  parseBirthTime,
  type DayMasterProfile,
  type FourPillarsChart,
} from "./day-master";

/**
 * 글로벌(영어) 앱 유료 풀이 2종 — 연애 사주 5챕터(love)·궁합 5챕터(match).
 * 계산(근거)은 여기서 정하고, AI 는 그 계산과 손님이 고른 상황/고민을 Seol 말투 영어로 풀어 쓴다.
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
export type GlobalLoveStatus = "single" | "crush" | "relationship" | "ex";
export type GlobalLoveFocus = "next_partner" | "pattern" | "their_feelings" | "turning_point";
export type GlobalOrientation = "men" | "women" | "everyone";

export type LoveInput = {
  birthDate: string;
  birthTime?: string;
  name?: string;
  orientation?: GlobalOrientation;
  loveStatus?: GlobalLoveStatus;
  focus?: GlobalLoveFocus;
  worry?: string;
};

export type MatchInput = {
  me: { name: string; birthDate: string };
  them: { name: string; birthDate: string };
  relation: GlobalRelation;
};

export type LoveCalc = {
  dayMaster: DayMasterProfile;
  pillars: FourPillarsChart;
  /** 배우자 자리(일지) */
  spousePalace: { animal: string; element: string };
  /** 사주에 도화가 있는지 */
  peachInChart: boolean;
  peachAnimal: string;
  missing: string[];
  bestMonths: { month: string; reason: "peach" | "harmony" }[];
  carefulMonths: string[];
};

function chartOf(birthDate: string, birthTime?: string) {
  const profile = dayMasterFromDate(birthDate);
  const pillars = calculateFourPillars(birthDate, birthTime);
  if (!profile || !pillars) throw new Error("Please enter a valid birth date.");
  const [y, m, d] = birthDate.split("-").map(Number);
  const parsedTime = parseBirthTime(birthTime);
  const ec = Solar.fromYmdHms(y, m, d, parsedTime?.hour ?? 12, parsedTime?.minute ?? 0, 0).getLunar().getEightChar();
  ec.setSect(2);
  return { profile, pillars, ec, hasBirthTime: Boolean(parsedTime) };
}

export function calculateLove(input: LoveInput): LoveCalc {
  const { profile, pillars, ec, hasBirthTime } = chartOf(input.birthDate, input.birthTime);
  const dayBranch = ec.getDayZhi();
  const branches = [ec.getYearZhi(), ec.getMonthZhi(), dayBranch, ...(hasBirthTime ? [ec.getTimeZhi()] : [])];
  const peaches = new Set([PEACH[ec.getYearZhi()], PEACH[dayBranch]]);
  const chars = [
    ec.getYearGan(), ec.getYearZhi(),
    ec.getMonthGan(), ec.getMonthZhi(),
    ec.getDayGan(), dayBranch,
    ...(hasBirthTime ? [ec.getTimeGan(), ec.getTimeZhi()] : []),
  ];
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
    pillars,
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

export const LOVE_TITLES = [
  "Chapter 1 · The Hidden Pattern",
  "Chapter 2 · Your Next Fated Match",
  "Chapter 3 · How They Fall for You",
  "Chapter 4 · Red Flags & Karmic Traps",
  `Chapter 5 · Your ${YEAR} Love Turning Points`,
];

const LOVE_STATUS_TEXT: Record<GlobalLoveStatus, string> = {
  single: "currently single and waiting for the right match",
  crush: "currently thinking about a crush or situationship",
  relationship: "currently in a relationship",
  ex: "still thinking about an ex",
};

const LOVE_FOCUS_TEXT: Record<GlobalLoveFocus, string> = {
  next_partner: "who their next fated partner will be",
  pattern: "why their love patterns keep repeating",
  their_feelings: "what the other person truly feels and notices about them",
  turning_point: `their biggest love turning points in ${YEAR}`,
};

const ORIENTATION_TEXT: Record<GlobalOrientation, string> = {
  men: "attracted to men",
  women: "attracted to women",
  everyone: "open to partners of any gender (use gender-neutral partner wording)",
};

export function describeLove(c: LoveCalc, input?: LoveInput): string {
  const dm = c.dayMaster;
  const p = c.pillars;
  const pillarLine = `Four Pillars: Year ${p.year.stem.roman} ${p.year.branch.animal}, Month ${p.month.stem.roman} ${p.month.branch.animal}, Day ${p.day.stem.roman} ${p.day.branch.animal}, Hour ${p.hour ? `${p.hour.stem.roman} ${p.hour.branch.animal}` : "unknown"}.`;
  const lines = [
    input?.name ? `Reader's name: ${input.name}. Address them by name naturally once or twice.` : "Reader's name: not given.",
    input?.orientation ? `Romantic preference: ${ORIENTATION_TEXT[input.orientation]}.` : "Romantic preference: use gender-neutral partner wording.",
    input?.loveStatus ? `Current love situation: ${LOVE_STATUS_TEXT[input.loveStatus]}.` : "",
    input?.focus ? `Most urgent question: ${LOVE_FOCUS_TEXT[input.focus]}.` : "",
    input?.worry ? `Reader's personal note (answer this thoughtfully without repeating it verbatim): "${input.worry}"` : "",
    pillarLine,
    `Day Master: ${dm.name} (${dm.symbol}). Core nature: ${dm.you}`,
    `Spouse palace (day branch): the ${c.spousePalace.animal}, ${c.spousePalace.element} energy.`,
    `Peach Blossom (charm star) animal: ${c.peachAnimal}. ${c.peachInChart ? "It already sits in their birth chart: natural magnetism." : "It is not in their birth chart: their charm grows with familiarity, not at first glance."}`,
    `Missing elements in the chart: ${c.missing.length ? c.missing.join(", ") : "none, all five are present"}. A partner strong in a missing element feels like "home".`,
    `Best months for love in ${YEAR}: ${c.bestMonths.map((b) => `${b.month} (${b.reason === "peach" ? "Peach Blossom month, meeting and attraction" : "month harmonizes with the spouse palace, closeness and commitment"})`).join("; ") || "none stand out"}.`,
    `Careful months in ${YEAR}: ${c.carefulMonths.map((m) => `${m} (month clashes with the spouse palace, arguments or sudden distance)`).join("; ") || "none"}.`,
  ];
  return lines.filter(Boolean).join("\n");
}

export async function generateLove(c: LoveCalc, input?: LoveInput): Promise<LoveDetail> {
  const months = [
    ...c.bestMonths.map((b) => ({ month: b.month, good: true })),
    ...c.carefulMonths.map((m) => ({ month: m, good: false })),
  ].sort((a, b) => MONTHS.indexOf(a.month) - MONTHS.indexOf(b.month));

  const raw = await askSeol(
    `Write a rich, deeply personal 5-chapter paid K-Saju love reading from these computed facts.
${describeLove(c, input)}

JSON shape:
{"opening": "2 to 3 vivid sentences, Seol greets the reader (by name if provided) and names their Day Master",
 "sections": [${LOVE_TITLES.map((t) => `{"title": "${t}", "body": "110 to 150 words, sharp and concrete"}`).join(", ")}],
 "months": [${months.map((m) => `{"month": "${m.month}", "note": "one vivid actionable sentence for that month"}`).join(", ")}],
 "closing": "2 sentences, Seol's unforgettable parting advice"}`,
    3400,
  );

  const rawMonths = Array.isArray(raw.months) ? (raw.months as Record<string, unknown>[]) : [];
  return {
    opening: str(raw.opening, `${input?.name ? `${input.name}, so` : "So"} you're ${c.dayMaster.name}. Let's look straight at your heart.`),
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
export const MATCH_TITLES = [
  "Chapter 1 · Why You're Pulled Together",
  "Chapter 2 · How They Really See You",
  "Chapter 3 · Where You'll Clash",
  "Chapter 4 · Can It Actually Last?",
  "Chapter 5 · Seol's Next Move for You",
];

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
    `Write a rich 5-chapter paid compatibility reading from these computed facts.
${describeMatch(input, c)}${exNote}

JSON shape:
{"opening": "2 to 3 sentences, Seol reacts to this pair and the score",
 "sections": [${MATCH_TITLES.map((t) => `{"title": "${t}", "body": "100 to 140 words, vivid and honest"}`).join(", ")}],
 "closing": "2 sentences, Seol's parting advice"}`,
    2800,
  );
  return {
    opening: str(raw.opening, `${c.score} out of 100. Let's see why.`),
    sections: sections(raw.sections, MATCH_TITLES),
    closing: str(raw.closing),
  };
}

// ───────────── #3. Why Did They Go Cold? (Ex & Situationship) ─────────────

export type GlobalExStage = "ghosted" | "mixed" | "breakup" | "nocontact";
export type ExInput = {
  birthDate: string;
  birthTime?: string;
  name?: string;
  theirName?: string;
  theirBirthDate?: string;
  stage: GlobalExStage;
  worry?: string;
};

export type ExCalc = {
  love: LoveCalc;
  match?: { score: number; grade: string; theirDayMaster: string; stemRelation: string; spouseRelation: string };
};

export type ExDetail = {
  opening: string;
  verdict: string;
  sections: ReadingSection[];
  closing: string;
};

export const EX_TITLES = [
  "Chapter 1 · Why They Actually Went Cold",
  "Chapter 2 · What They Still Feel in Silence",
  "Chapter 3 · Will They Reach Out Again?",
  "Chapter 4 · Text First or Hold Back?",
  `Chapter 5 · Your ${YEAR} Turning Point With Them`,
];

const EX_STAGE_DESC: Record<GlobalExStage, string> = {
  ghosted: "they suddenly faded out or stopped replying after things felt warm",
  mixed: "they send hot-and-cold signals and keep things in an unclear situationship",
  breakup: "they recently broke up and the reader feels the chapter is unfinished",
  nocontact: "they are currently in no-contact after an intense connection",
};

export function calculateEx(input: ExInput): ExCalc {
  const love = calculateLove({ birthDate: input.birthDate, birthTime: input.birthTime, name: input.name });
  let match: ExCalc["match"];
  if (input.theirBirthDate && dayMasterFromDate(input.theirBirthDate)) {
    const mc = calculateGlobalMatch({
      me: { name: input.name || "", birthDate: input.birthDate },
      them: { name: input.theirName || "", birthDate: input.theirBirthDate },
      relation: "ex",
    });
    const themDm = dayMasterFromDate(input.theirBirthDate)!;
    match = {
      score: mc.score,
      grade: MATCH_GRADE[mc.grade],
      theirDayMaster: `${themDm.name} (${themDm.symbol})`,
      stemRelation: STEM_REL[mc.stemRelation],
      spouseRelation: BRANCH_REL[mc.dayBranchRelation],
    };
  }
  return { love, match };
}

export async function generateEx(input: ExInput, c: ExCalc): Promise<ExDetail> {
  const me = input.name || "the reader";
  const them = input.theirName || "this person";
  const facts = [
    `Reader: ${me}. Person on their mind: ${them}.`,
    `Situation: ${EX_STAGE_DESC[input.stage]}.`,
    input.worry ? `Reader's private note: "${input.worry}"` : "",
    describeLove(c.love, { birthDate: input.birthDate, birthTime: input.birthTime, name: input.name }),
    c.match
      ? `Optional pair chart computed: Score ${c.match.score}/100 (${c.match.grade}). ${them} is ${c.match.theirDayMaster}. Day Masters: ${c.match.stemRelation}. Spouse palaces: ${c.match.spouseRelation}.`
      : "The other person's birthday was not provided — focus sharply on the reader's chart, spouse palace, and 2027 clash/harmony timing without inventing their chart.",
  ]
    .filter(Boolean)
    .join("\n");

  const raw = await askSeol(
    `Write a piercing, compassionate 5-chapter paid K-Saju Ex & Situationship reading ("Why Did They Go Cold?") from these computed facts.
${facts}

JSON shape:
{"opening": "2 sentences, Seol reads the lingering red thread between them",
 "verdict": "Short 5 to 9 word crisp verdict banner (e.g. 'Unfinished pull, but do not chase first')",
 "sections": [${EX_TITLES.map((t) => `{"title": "${t}", "body": "105 to 145 words, emotionally sharp, honest and practical"}`).join(", ")}],
 "closing": "2 sentences, Seol's grounded advice for tonight"}`,
    3200,
  );

  return {
    opening: str(raw.opening, `I see why ${them} is still on your mind at 3 a.m. Let's look at the thread between you.`),
    verdict: str(raw.verdict, "Read the silence clearly before you reach out"),
    sections: sections(raw.sections, EX_TITLES),
    closing: str(raw.closing),
  };
}

// ───────────── #4. 2027 Destiny, Career & Wealth Blueprint ─────────────

export type GlobalCareerFocus = "promotion" | "switch" | "business" | "wealth";
export type YearInput = {
  birthDate: string;
  birthTime?: string;
  name?: string;
  careerFocus?: GlobalCareerFocus;
  worry?: string;
};

export type YearCalc = {
  dayMaster: DayMasterProfile;
  pillars: FourPillarsChart;
  yearElement: string;
  yearAnimal: string;
  /** 2027 丁未 년간·년지 오행이 일간에게 주는 흐름 */
  yearTheme: string;
  peakMonths: { month: string; reason: "wealth" | "harmony" }[];
  carefulMonths: string[];
};

export type YearDetail = {
  opening: string;
  themeBanner: string;
  sections: ReadingSection[];
  months: { month: string; note: string; good: boolean }[];
  closing: string;
};

export const YEAR_TITLES = [
  `Chapter 1 · Your ${YEAR} Theme & Turning Point`,
  "Chapter 2 · Career & Breakthrough Timing",
  "Chapter 3 · Money Flow & Wealth Traps",
  "Chapter 4 · Who Helps You — Who Drains You",
  `Chapter 5 · Seol's ${YEAR} Power Playbook`,
];

const CAREER_FOCUS_TEXT: Record<GlobalCareerFocus, string> = {
  promotion: "stepping up in current career, recognition, and leadership",
  switch: "switching jobs, changing industries, or relocating for better alignment",
  business: "building a side project, freelance work, or independent business",
  wealth: "stabilizing finances, increasing income, and avoiding costly mistakes",
};

export function calculateYear(input: YearInput): YearCalc {
  const { profile, pillars, ec } = chartOf(input.birthDate, input.birthTime);
  const dayBranch = ec.getDayZhi();
  const monthBranch = ec.getMonthZhi();
  // 2027 = 丁未 (Fire Goat)
  const yearGan = "丁";
  const yearZhi = "未";
  const yearEl = STEM_ELEMENT[yearGan];
  const yearAnimal = ANIMAL[yearZhi];

  const elKeyMap: Record<string, "wood" | "fire" | "earth" | "metal" | "water"> = {
    Wood: "wood", Fire: "fire", Earth: "earth", Metal: "metal", Water: "water",
  };
  const yearFavorable = pillars.favorableElements.includes("fire") || pillars.favorableElements.includes("earth");
  const yearTheme = yearFavorable
    ? `${YEAR} Fire-Goat energy feeds your favorable ${pillars.favorableElements.join("/")} side — a momentum year for bold moves.`
    : `${YEAR} Fire-Goat energy tests your pacing — precision, selective commitments, and protecting energy beat reckless leaps.`;

  const peakMonths: YearCalc["peakMonths"] = [];
  const carefulMonths: string[] = [];

  MONTHS.forEach((name, i) => {
    const mEc = Solar.fromYmdHms(YEAR, i + 1, 15, 12, 0, 0).getLunar().getEightChar();
    const mb = mEc.getMonthZhi();
    const mEl = elKeyMap[BRANCH_ELEMENT[mb]];
    if (CLASH[dayBranch] === mb || CLASH[monthBranch] === mb) {
      carefulMonths.push(name);
    } else if (isHarmony(mb, dayBranch) || isHarmony(mb, monthBranch)) {
      peakMonths.push({ month: name, reason: "harmony" });
    } else if (mEl && pillars.favorableElements.includes(mEl)) {
      peakMonths.push({ month: name, reason: "wealth" });
    }
  });

  return {
    dayMaster: profile,
    pillars,
    yearElement: yearEl,
    yearAnimal,
    yearTheme,
    peakMonths: peakMonths.slice(0, 6),
    carefulMonths: carefulMonths.slice(0, 3),
  };
}

export async function generateYear(input: YearInput, c: YearCalc): Promise<YearDetail> {
  const months = [
    ...c.peakMonths.map((b) => ({ month: b.month, good: true })),
    ...c.carefulMonths.map((m) => ({ month: m, good: false })),
  ].sort((a, b) => MONTHS.indexOf(a.month) - MONTHS.indexOf(b.month));

  const facts = [
    input.name ? `Reader's name: ${input.name}.` : "",
    input.careerFocus ? `Primary 2027 focus: ${CAREER_FOCUS_TEXT[input.careerFocus]}.` : "",
    input.worry ? `Reader's personal question: "${input.worry}"` : "",
    `Day Master: ${c.dayMaster.name} (${c.dayMaster.symbol}). Chart strength: ${c.pillars.strength}.`,
    `Month pillar (career palace): ${c.pillars.month.stem.roman} ${c.pillars.month.branch.animal} (${c.pillars.month.stem.tenGod}/${c.pillars.month.branch.tenGod}).`,
    `Favorable elements: ${c.pillars.favorableElements.join(", ")}. Missing elements: ${c.pillars.missingElements.join(", ") || "none"}.`,
    `2027 pillar: Jeong-Mi (Fire Goat). ${c.yearTheme}`,
    `Peak opportunity months in ${YEAR}: ${c.peakMonths.map((m) => `${m.month} (${m.reason === "harmony" ? "alliance & support" : "favorable wealth/momentum element"})`).join("; ") || "steady year"}.`,
    `Caution months in ${YEAR}: ${c.carefulMonths.map((m) => `${m} (clash month — avoid impulsive contracts or burnout)`).join("; ") || "none"}.`,
  ]
    .filter(Boolean)
    .join("\n");

  const raw = await askSeol(
    `Write a rich 5-chapter paid ${YEAR} K-Saju Destiny, Career & Wealth Blueprint from these computed facts.
Remember: cultural self-reflection and career strategy only, no financial investment guarantees or legal/medical advice.
${facts}

JSON shape:
{"opening": "2 to 3 confident sentences introducing their ${YEAR} Fire-Goat year",
 "themeBanner": "Short 4 to 7 word ${YEAR} year headline (e.g. 'The Year Quiet Leverage Pays Off')",
 "sections": [${YEAR_TITLES.map((t) => `{"title": "${t}", "body": "110 to 150 words, concrete and energizing"}`).join(", ")}],
 "months": [${months.map((m) => `{"month": "${m.month}", "note": "one crisp actionable sentence for career/money timing"}`).join(", ")}],
 "closing": "2 sentences, Seol's bold closing blessing for ${YEAR}"}`,
    3400,
  );

  const rawMonths = Array.isArray(raw.months) ? (raw.months as Record<string, unknown>[]) : [];
  return {
    opening: str(raw.opening, `${YEAR} is the Fire-Goat year, and your ${c.dayMaster.name} chart is ready to move.`),
    themeBanner: str(raw.themeBanner, `Your ${YEAR} Turning Point`),
    sections: sections(raw.sections, YEAR_TITLES),
    months: months.map((m) => ({
      ...m,
      note: str(rawMonths.find((r) => r?.month === m.month)?.note),
    })),
    closing: str(raw.closing),
  };
}
