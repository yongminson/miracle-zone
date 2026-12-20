import { Solar } from "lunar-javascript";
import { countPillarElements, sajuStrength } from "@/lib/saju/strength";
import { CLASH, isHarmony } from "@/lib/newyear/newyear-engine";

/**
 * 글로벌(영어) 앱 — 일간(Day Master) 카드 + 만세력 4기둥 원국표·십성·신강약 + 무료 티저 모델.
 */

export type StemKey = "gap" | "eul" | "byeong" | "jeong" | "mu" | "gi" | "gyeong" | "sin" | "im" | "gye";
export type ElementKey = "wood" | "fire" | "earth" | "metal" | "water";

export type DayMasterProfile = {
  key: StemKey;
  hanja: string;
  /** "Gap Wood" 처럼 카드 맨 위에 쓰는 이름 */
  name: string;
  element: ElementKey;
  yang: boolean;
  /** 상징 한 줄 — "The Pine Tree" */
  symbol: string;
  /** 무당 캐릭터가 결과를 처음 말할 때 한 줄 */
  reveal: string;
  you: string;
  love: string;
  shadow: string;
};

const HANJA_TO_KEY: Record<string, StemKey> = {
  甲: "gap", 乙: "eul", 丙: "byeong", 丁: "jeong", 戊: "mu", 己: "gi", 庚: "gyeong", 辛: "sin", 壬: "im", 癸: "gye",
};

export const DAY_MASTERS: Record<StemKey, DayMasterProfile> = {
  gap: {
    key: "gap", hanja: "甲", name: "Gap Wood", element: "wood", yang: true,
    symbol: "The Pine Tree",
    reveal: "A pine tree walked into my shrine. Tall, stubborn, and still growing.",
    you: "You grow straight up, whatever the weather. People lean on you because you don't bend easily, and you'd rather lead than wait for permission.",
    love: "You love like you build: slowly, for the long run. You need a partner you can respect, not one you have to carry.",
    shadow: "A tree that never bends can snap. Saying 'I was wrong' is not the same as falling.",
  },
  eul: {
    key: "eul", hanja: "乙", name: "Eul Wood", element: "wood", yang: false,
    symbol: "The Climbing Vine",
    reveal: "A vine. Soft on the outside, impossible to pull out once you take root.",
    you: "You find a way through any crack. You read rooms fast, adapt faster, and quietly end up exactly where you wanted to be.",
    love: "You bloom when someone gives you something steady to hold on to. Affection, given daily, matters more to you than grand gestures.",
    shadow: "Wrapping yourself around the wrong person feels like love. It isn't. Check what you're climbing.",
  },
  byeong: {
    key: "byeong", hanja: "丙", name: "Byeong Fire", element: "fire", yang: true,
    symbol: "The Sun",
    reveal: "The whole room got brighter when you came in. Of course. You're the sun.",
    you: "You shine on everyone without choosing. Generous, loud in the best way, and honest to a fault. People feel warmer just standing near you.",
    love: "You fall fast and you fall openly. You want someone who can enjoy your light without trying to dim it.",
    shadow: "The sun burns out the people closest to it. Rest is not weakness, and not everyone wants noon all day.",
  },
  jeong: {
    key: "jeong", hanja: "丁", name: "Jeong Fire", element: "fire", yang: false,
    symbol: "The Candle Flame",
    reveal: "I lit a candle for you an hour ago. Now I see why. You are one.",
    you: "Your warmth is focused, not loud. You notice what others miss, remember small things, and light up one person at a time.",
    love: "You love deeply and privately. One real person matters more to you than a crowd of admirers.",
    shadow: "A candle flickers in every draft. Don't let one cold word decide how bright you're allowed to be.",
  },
  mu: {
    key: "mu", hanja: "戊", name: "Mu Earth", element: "earth", yang: true,
    symbol: "The Mountain",
    reveal: "A mountain. Calm, huge, and very hard to move. I like you already.",
    you: "You are the steady one. When everything shakes, people come to you. You keep secrets, keep promises, and keep your head.",
    love: "You don't chase. You stay. Your love is shelter, and the right person will notice how safe they feel with you.",
    shadow: "Mountains don't talk about their feelings. Say it out loud before someone mistakes your silence for distance.",
  },
  gi: {
    key: "gi", hanja: "己", name: "Gi Earth", element: "earth", yang: false,
    symbol: "The Garden Soil",
    reveal: "Garden soil. Everything planted near you grows. Have you noticed?",
    you: "You take care of people, quietly and practically. You remember who needs what, and you make places feel like home.",
    love: "You love by tending: meals, check-ins, small fixes. You need someone who tends to you back, not just takes the harvest.",
    shadow: "Soil can be drained dry. Caring for everyone first is how you end up with nothing left for yourself.",
  },
  gyeong: {
    key: "gyeong", hanja: "庚", name: "Gyeong Metal", element: "metal", yang: true,
    symbol: "The Iron Blade",
    reveal: "Iron. You cut straight to the point. Good. So do I.",
    you: "You are decisive, loyal, and allergic to nonsense. You say what you mean, and you protect your people without being asked.",
    love: "You love with your whole sense of loyalty. Once you choose someone, you would fight the world for them.",
    shadow: "A blade that cuts everything cuts the hand that holds it too. Soften the edge with the ones you love.",
  },
  sin: {
    key: "sin", hanja: "辛", name: "Sin Metal", element: "metal", yang: false,
    symbol: "The Jewel",
    reveal: "A jewel. Polished, sharp-eyed, and secretly very sensitive.",
    you: "You have taste and standards, and you notice every flaw, starting with your own. You shine brightest when someone sees your worth.",
    love: "You want to be chosen, clearly and on purpose. Half-hearted attention feels like an insult to you.",
    shadow: "Jewels are cut by pressure. You don't need to be flawless to be loved.",
  },
  im: {
    key: "im", hanja: "壬", name: "Im Water", element: "water", yang: true,
    symbol: "The Ocean",
    reveal: "The ocean. Deep, restless, and much bigger than you let people see.",
    you: "Your mind never stops moving. You are curious, free, and wise beyond your plans. Rules feel like walls to you.",
    love: "You need space to breathe inside a relationship. The right person is a harbor, not a cage.",
    shadow: "An ocean without a shore floods everything. Choose a direction and let the waves carry you there.",
  },
  gye: {
    key: "gye", hanja: "癸", name: "Gye Water", element: "water", yang: false,
    symbol: "The Rain",
    reveal: "Rain. Gentle, quiet, and it gets into everything. Even me.",
    you: "You feel what others feel before they say it. Intuitive, imaginative, and quietly wise, you change people slowly, like rain changes stone.",
    love: "You love with your whole intuition. You know when something is wrong long before anyone tells you.",
    shadow: "You soak up other people's moods. Not every storm you feel is yours to carry.",
  },
};

export type PillarStem = {
  hanja: string;
  roman: string;
  element: ElementKey;
  yang: boolean;
  /** 십성(Ten God) 영문 라벨 — 일간은 "Day Master" */
  tenGod: string;
};

export type PillarBranch = {
  hanja: string;
  animal: string;
  element: ElementKey;
  /** 지지 본기 기준 십성 */
  tenGod: string;
};

export type SajuPillar = {
  stem: PillarStem;
  branch: PillarBranch;
};

export type FourPillarsChart = {
  year: SajuPillar;
  month: SajuPillar;
  day: SajuPillar;
  hour: SajuPillar | null;
  hasBirthTime: boolean;
  elementCounts: Record<ElementKey, number>;
  dominantElement: ElementKey;
  missingElements: ElementKey[];
  /** 신강(Strong) / 신약(Delicate) 판정 — lib/saju/strength.ts 동일 기준 */
  strength: "Strong" | "Delicate";
  favorableElements: ElementKey[];
  spousePalace: { hanja: string; animal: string; element: ElementKey; tenGod: string };
  peachAnimal: string;
  peachInChart: boolean;
};

export type TeaserContext = {
  name?: string;
  orientation?: "men" | "women" | "everyone";
  loveStatus?: "single" | "crush" | "relationship" | "ex";
  focus?: "next_partner" | "pattern" | "their_feelings" | "turning_point";
  worry?: string;
};

export type PartnerSilhouette = {
  audienceLabel: string;
  energyTag: string;
  vibe: string;
  firstImpression: string;
};

export type FreeTeaser = {
  source: "ai" | "chart";
  headline: string;
  /** 타이트사주 4비트 구조: ① 정곡 찌르기 → ② 숨긴 결핍 → ③ 끌리는 상대 → ④ 지금의 전환점 */
  beats: string[];
  cliffhanger: string;
  partnerSilhouette: PartnerSilhouette;
  /** 잠금된 5개 챕터 각각에 붙는 개인화 1줄 훅 */
  chapterHooks: string[];
};

type BaseStemMeta = { hanja: string; roman: string; element: ElementKey; yang: boolean };
type BaseBranchMeta = { hanja: string; animal: string; element: ElementKey; mainStem: string };

const STEM_META: Record<string, BaseStemMeta> = {
  甲: { hanja: "甲", roman: "Gap", element: "wood", yang: true },
  乙: { hanja: "乙", roman: "Eul", element: "wood", yang: false },
  丙: { hanja: "丙", roman: "Byeong", element: "fire", yang: true },
  丁: { hanja: "丁", roman: "Jeong", element: "fire", yang: false },
  戊: { hanja: "戊", roman: "Mu", element: "earth", yang: true },
  己: { hanja: "己", roman: "Gi", element: "earth", yang: false },
  庚: { hanja: "庚", roman: "Gyeong", element: "metal", yang: true },
  辛: { hanja: "辛", roman: "Sin", element: "metal", yang: false },
  壬: { hanja: "壬", roman: "Im", element: "water", yang: true },
  癸: { hanja: "癸", roman: "Gye", element: "water", yang: false },
};

const BRANCH_META: Record<string, BaseBranchMeta> = {
  子: { hanja: "子", animal: "Rat", element: "water", mainStem: "癸" },
  丑: { hanja: "丑", animal: "Ox", element: "earth", mainStem: "己" },
  寅: { hanja: "寅", animal: "Tiger", element: "wood", mainStem: "甲" },
  卯: { hanja: "卯", animal: "Rabbit", element: "wood", mainStem: "乙" },
  辰: { hanja: "辰", animal: "Dragon", element: "earth", mainStem: "戊" },
  巳: { hanja: "巳", animal: "Snake", element: "fire", mainStem: "丙" },
  午: { hanja: "午", animal: "Horse", element: "fire", mainStem: "丁" },
  未: { hanja: "未", animal: "Goat", element: "earth", mainStem: "己" },
  申: { hanja: "申", animal: "Monkey", element: "metal", mainStem: "庚" },
  酉: { hanja: "酉", animal: "Rooster", element: "metal", mainStem: "辛" },
  戌: { hanja: "戌", animal: "Dog", element: "earth", mainStem: "戊" },
  亥: { hanja: "亥", animal: "Pig", element: "water", mainStem: "壬" },
};

const EL_ORDER: ElementKey[] = ["wood", "fire", "earth", "metal", "water"];

function tenGodOf(dayStem: BaseStemMeta, targetStem: BaseStemMeta): string {
  const diff = (EL_ORDER.indexOf(targetStem.element) - EL_ORDER.indexOf(dayStem.element) + 5) % 5;
  const samePol = dayStem.yang === targetStem.yang;
  if (diff === 0) return samePol ? "Companion" : "Rival";
  if (diff === 1) return samePol ? "Expression" : "Rebel";
  if (diff === 2) return samePol ? "Wild Wealth" : "Steady Wealth";
  if (diff === 3) return samePol ? "Wild Power" : "Authority";
  return samePol ? "Mystic Seal" : "Nurturing Seal";
}

const PEACH_BRANCH: Record<string, string> = {
  申: "酉", 子: "酉", 辰: "酉",
  寅: "卯", 午: "卯", 戌: "卯",
  巳: "午", 酉: "午", 丑: "午",
  亥: "子", 卯: "子", 未: "子",
};

export const ELEMENT_LABEL: Record<ElementKey, string> = {
  wood: "Wood",
  fire: "Fire",
  earth: "Earth",
  metal: "Metal",
  water: "Water",
};

const ELEMENT_PARTNER_VIBE: Record<ElementKey, { tag: string; vibe: string; firstImpression: string }> = {
  wood: {
    tag: "Wood · Tall Growth Energy",
    vibe: "Curious, warm, and always building toward something bigger — someone who gives your emotions fresh air.",
    firstImpression: "Calm eyes, effortless warmth, and an unexpectedly direct laugh the first time you talk.",
  },
  fire: {
    tag: "Fire · Magnetic Warmth",
    vibe: "Bright, expressive, and impossible to ignore — someone who melts your overthinking before you notice.",
    firstImpression: "They light up the moment they focus on you, making a crowded room feel suddenly quiet.",
  },
  earth: {
    tag: "Earth · Unshakable Anchor",
    vibe: "Grounded, patient, and steady under pressure — someone whose actions match their words every time.",
    firstImpression: "Quietly composed at first glance, with a protective calm that makes your guard drop.",
  },
  metal: {
    tag: "Metal · Sharp & Devoted",
    vibe: "Clean-edged, principled, and fiercely loyal once chosen — zero mind games, zero mixed signals.",
    firstImpression: "Polished, slightly hard to read at first, until one thoughtful gesture gives everything away.",
  },
  water: {
    tag: "Water · Deep Intuition",
    vibe: "Perceptive, fluid, and emotionally fluent — someone who catches what you mean even when you go quiet.",
    firstImpression: "A lingering gaze and an eerie sense that you have known each other somewhere before.",
  },
};

/** "HH:MM" (24시간) 검사 — 비어 있거나 잘못된 값이면 null */
export function parseBirthTime(birthTime?: string): { hour: number; minute: number } | null {
  if (!birthTime) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(birthTime.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

/** "YYYY-MM-DD"(양력) → 일간. 잘못된 날짜면 null */
export function dayMasterFromDate(birthDate: string): DayMasterProfile | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || y > 2100 || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  const stem = Solar.fromYmdHms(y, mo, d, 12, 0, 0).getLunar().getEightChar().getDayGan();
  const key = HANJA_TO_KEY[stem];
  return key ? DAY_MASTERS[key] : null;
}

/** 양력 생년월일 + 선택적 출생시간 → 사주 4기둥 원국표·십성·신강약 계산 (AI 없음, 만세력 정밀 계산) */
export function calculateFourPillars(birthDate: string, birthTime?: string): FourPillarsChart | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || y > 2100 || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;

  const parsedTime = parseBirthTime(birthTime);
  const ec = Solar.fromYmdHms(y, mo, d, parsedTime?.hour ?? 12, parsedTime?.minute ?? 0, 0).getLunar().getEightChar();
  ec.setSect(2);

  const dayStemBase = STEM_META[ec.getDayGan()];
  if (!dayStemBase) return null;

  const makePillar = (gan: string, zhi: string, isDay = false): SajuPillar | null => {
    const s = STEM_META[gan];
    const b = BRANCH_META[zhi];
    if (!s || !b) return null;
    const branchStem = STEM_META[b.mainStem];
    return {
      stem: { ...s, tenGod: isDay ? "Day Master" : tenGodOf(dayStemBase, s) },
      branch: {
        hanja: b.hanja,
        animal: b.animal,
        element: b.element,
        tenGod: branchStem ? tenGodOf(dayStemBase, branchStem) : "Balance",
      },
    };
  };

  const year = makePillar(ec.getYearGan(), ec.getYearZhi());
  const month = makePillar(ec.getMonthGan(), ec.getMonthZhi());
  const day = makePillar(ec.getDayGan(), ec.getDayZhi(), true);
  const hour = parsedTime ? makePillar(ec.getTimeGan(), ec.getTimeZhi()) : null;
  if (!year || !month || !day) return null;

  const activePillars = [year, month, day, ...(hour ? [hour] : [])];
  const elementCounts: Record<ElementKey, number> = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  for (const p of activePillars) {
    elementCounts[p.stem.element] += 1;
    elementCounts[p.branch.element] += 1;
  }

  const missingElements = EL_ORDER.filter((e) => elementCounts[e] === 0);
  const dominantElement = EL_ORDER.reduce((best, cur) => (elementCounts[cur] > elementCounts[best] ? cur : best), day.stem.element);

  const weighted = countPillarElements(
    activePillars.map((p) => ({ stem: p.stem.hanja, branch: p.branch.hanja })),
    1,
  );
  const strResult = sajuStrength(day.stem.element, weighted);

  const peachSet = new Set([PEACH_BRANCH[year.branch.hanja], PEACH_BRANCH[day.branch.hanja]].filter(Boolean));
  const peachInChart = activePillars.some((p) => peachSet.has(p.branch.hanja));
  const peachAnimal = [...peachSet].map((b) => BRANCH_META[b]?.animal).filter(Boolean).join(" or ");

  return {
    year,
    month,
    day,
    hour,
    hasBirthTime: Boolean(hour),
    elementCounts,
    dominantElement,
    missingElements,
    strength: strResult.isStrong ? "Strong" : "Delicate",
    favorableElements: strResult.favorable,
    spousePalace: day.branch,
    peachAnimal,
    peachInChart,
  };
}

export function buildPartnerSilhouette(chart: FourPillarsChart, orientation?: TeaserContext["orientation"]): PartnerSilhouette {
  const targetElement = chart.missingElements[0] ?? chart.favorableElements[0] ?? chart.spousePalace.element;
  const spec = ELEMENT_PARTNER_VIBE[targetElement];
  const audienceLabel =
    orientation === "men"
      ? "Silhouette · The Man Your Chart Pulls In"
      : orientation === "women"
        ? "Silhouette · The Woman Your Chart Pulls In"
        : "Silhouette · The Match Your Chart Pulls In";
  return {
    audienceLabel,
    energyTag: spec.tag,
    vibe: spec.vibe,
    firstImpression: spec.firstImpression,
  };
}

/** 결정론적 무료 티저 (AI 실패·미사용·궁합 미리보기 시 즉시 폴백) */
export function buildFreeTeaser(profile: DayMasterProfile, chart: FourPillarsChart, ctx: TeaserContext): FreeTeaser {
  const who = ctx.name?.trim() ? ctx.name.trim() : "";
  const partnerSilhouette = buildPartnerSilhouette(chart, ctx.orientation);
  const targetElement = chart.missingElements[0] ?? chart.favorableElements[0];

  const statusHeadline: Record<NonNullable<TeaserContext["loveStatus"]>, string> = {
    single: "Why the right person hasn't clicked yet",
    crush: "Why this person won't leave your head",
    relationship: "The unspoken tension inside your love chart",
    ex: "Why that chapter still feels unfinished",
  };

  const beat1 = `${who ? `You're interesting, ${who} — ` : ""}your ${profile.name} Day Master sits over a ${chart.spousePalace.animal} spouse palace (${chart.spousePalace.tenGod}), so you feel everything faster than you ever admit out loud.`;

  const beat2 =
    chart.strength === "Strong"
      ? `What quietly exhausts you isn't being alone — it's acting unbothered while carrying the whole emotional weight by yourself.`
      : `What quietly exhausts you is giving people the benefit of the doubt until your own tank runs dry, then pulling away all at once.`;

  const beat3 =
    chart.missingElements.length > 0
      ? `Because your chart has zero ${ELEMENT_LABEL[chart.missingElements[0]]}, you unconsciously fall hardest for someone whose ${ELEMENT_LABEL[chart.missingElements[0]]} energy feels like instant relief.`
      : `With ${chart.peachInChart ? `an active ${chart.peachAnimal} Peach Blossom star` : `a slow-burn ${chart.peachAnimal} Peach Blossom star`}, flashy charm bores you — steady, unmistakable devotion is what hooks you.`;

  const beat4ByStatus: Record<NonNullable<TeaserContext["loveStatus"]>, string> = {
    single: `Right now you're done settling for almost-relationships — and your 2027 chart already marks the exact months when someone with ${ELEMENT_LABEL[targetElement]} energy walks in.`,
    crush: `Right now you're trying to read between the lines of mixed signals — and your ${chart.spousePalace.animal} spouse palace shows whether this pull is real fate or a repeating trap.`,
    relationship: `Right now you want certainty, not guesswork — your chart shows the exact friction point between you and what shifts it in 2027.`,
    ex: `Right now part of you still replays what could have been — your chart separates genuine unfinished karma from a cycle you're finally meant to close.`,
  };

  const beat4 = ctx.loveStatus
    ? beat4ByStatus[ctx.loveStatus]
    : `Right now you're standing at a turning point in how you choose love — and your 2027 pillars are already lining up.`;

  const chapterHooks = [
    `Why your ${profile.name} × ${chart.spousePalace.animal} chart repeats the same quiet dynamic`,
    `The ${ELEMENT_LABEL[targetElement]} partner energy your chart naturally treats like home`,
    `How your ${chart.peachAnimal} Peach Blossom star hooks the right person without trying`,
    `The exact ${chart.strength.toLowerCase()}-chart blind spot that drains your peace`,
    `Your green-light Peach Blossom months and Clash warning months in 2027`,
  ];

  const focusCliffhanger: Record<NonNullable<TeaserContext["focus"]>, string> = {
    next_partner: `Seol mapped the exact temperament, first impression, and 2027 arrival months of your next fated match inside the 5 chapters below.`,
    pattern: `Seol uncovered the exact repeating blind spot in your ${chart.spousePalace.animal} spouse palace — and how to interrupt it for good.`,
    their_feelings: `Unlock all 5 chapters to see what silently hooks someone onto your chart — or check your exact 0–100 pair score below.`,
    turning_point: `2027 triggers specific Harmony and Clash months against your ${chart.spousePalace.animal} palace. Seol mapped every key month below.`,
  };

  return {
    source: "chart",
    headline: ctx.loveStatus ? statusHeadline[ctx.loveStatus] : "The hidden pattern inside your love chart",
    beats: [beat1, beat2, beat3, beat4],
    cliffhanger: ctx.focus
      ? focusCliffhanger[ctx.focus]
      : `Unlock Seol's complete 5-chapter K-Saju spoiler to see who your chart is pulling toward you and your key love months in 2027.`,
    partnerSilhouette,
    chapterHooks,
  };
}

export type DailyWhisper = {
  dateKey: string;
  dateLabel: string;
  todayPillar: string;
  todayHanja: string;
  energyScore: number;
  moodTag: string;
  whisper: string;
  luckyElement: string;
  doToday: string;
  avoidToday: string;
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Seol's Daily Whisper — AI 비용 0원, 오늘 일진(천간·지지) × 내 사주 합·충·도화·용신 계산.
 * 매일 다른 메시지와 점수를 제공해 앱 재방문(락인)을 만든다.
 */
export function calculateDailyWhisper(
  birthDate: string,
  birthTime?: string,
  clientDate?: string,
): DailyWhisper | null {
  const chart = calculateFourPillars(birthDate, birthTime);
  if (!chart) return null;

  const now = new Date();
  const dateKey =
    clientDate && /^\d{4}-\d{2}-\d{2}$/.test(clientDate.trim())
      ? clientDate.trim()
      : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}`;

  const [ty, tm, td] = dateKey.split("-").map(Number);
  const check = new Date(Date.UTC(ty, tm - 1, td));
  if (check.getUTCMonth() !== tm - 1 || check.getUTCDate() !== td) return null;

  const ec = Solar.fromYmdHms(ty, tm, td, 12, 0, 0).getLunar().getEightChar();
  const tStem = STEM_META[ec.getDayGan()];
  const tBranch = BRANCH_META[ec.getDayZhi()];
  if (!tStem || !tBranch) return null;

  const dayBranch = chart.day.branch.hanja;
  const peachSet = new Set([PEACH_BRANCH[chart.year.branch.hanja], PEACH_BRANCH[dayBranch]].filter(Boolean));
  const seed = (ty * 13 + tm * 31 + td * 7 + dayBranch.charCodeAt(0)) % 9;

  const isClashDay = CLASH[dayBranch] === tBranch.hanja;
  const isPeachDay = peachSet.has(tBranch.hanja);
  const isHarmonyDay = isHarmony(tBranch.hanja, dayBranch);
  const isFavorableDay =
    chart.favorableElements.includes(tStem.element) || chart.favorableElements.includes(tBranch.element);

  const luckyEl = ELEMENT_LABEL[chart.favorableElements[0] ?? chart.day.stem.element];

  let energyScore = 74 + seed;
  let moodTag = "Steady Clarity";
  let whisper = `Today's ${tStem.roman} ${tBranch.animal} sky moves quietly beside your ${chart.day.stem.roman} Day Master. Keep your pace calm and let people show their real intentions without rushing.`;
  let doToday = "Protect one hour of quiet focus and trust your first instinct.";
  let avoidToday = "Over-explaining yourself to someone who isn't listening.";

  if (isClashDay) {
    energyScore = 55 + (seed % 8);
    moodTag = "Guard Your Heart";
    whisper = `Today's ${tBranch.animal} branch clashes with your ${chart.spousePalace.animal} spouse palace. Old friction or blunt messages feel sharper than usual — wait before replying in the heat of the moment.`;
    doToday = "Draft sensitive texts in Notes first and revisit them tonight.";
    avoidToday = "Reopening old arguments or reading silence as rejection.";
  } else if (isPeachDay) {
    energyScore = 88 + (seed % 8);
    moodTag = "Peach Blossom Spark";
    whisper = `Your Peach Blossom star lights up under today's ${tBranch.animal} sky. Your warmth lands effortlessly — a glance, message, or brief conversation carries twice its usual magnetic pull.`;
    doToday = "Say yes to one spontaneous plan or send the light message you've held back.";
    avoidToday = "Hiding behind a cool mask when someone genuinely leans in.";
  } else if (isHarmonyDay) {
    energyScore = 85 + (seed % 9);
    moodTag = "Aligned Connection";
    whisper = `Today's ${tBranch.animal} energy harmonizes directly with your ${chart.spousePalace.animal} palace. Conversations flow deeper and trust builds naturally with the right person.`;
    doToday = "Ask one honest question you've been waiting to bring up.";
    avoidToday = "Second-guessing warmth when someone meets you halfway.";
  } else if (isFavorableDay) {
    energyScore = 80 + (seed % 8);
    moodTag = "Tailwind Day";
    whisper = `Today brings ${ELEMENT_LABEL[tStem.element]} energy that balances your ${chart.strength.toLowerCase()} chart. Decisions around work, money, and boundaries click cleanly into place.`;
    doToday = "Take one concrete step on a career or personal goal you delayed.";
    avoidToday = "Scattering your energy across people who only take.";
  }

  return {
    dateKey,
    dateLabel: `${MONTH_SHORT[tm - 1]} ${td}, ${ty}`,
    todayPillar: `${tStem.roman} ${ELEMENT_LABEL[tStem.element]} · ${tBranch.animal}`,
    todayHanja: `${tStem.hanja}${tBranch.hanja}`,
    energyScore,
    moodTag,
    whisper,
    luckyElement: luckyEl,
    doToday,
    avoidToday,
  };
}
