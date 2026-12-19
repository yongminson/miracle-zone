import { DAY_MASTERS, type ElementKey, type StemKey } from "@/lib/global/day-master";

/**
 * 영어 안내 페이지(일간 10종) — 검색·AI 검색에 나오게 하는 공개 페이지. AI 없이 명리 규칙으로 만든다.
 * 천간합: 甲己·乙庚·丙辛·丁壬·戊癸. 오행 상생: 목→화→토→금→수→목.
 */

export const SITE = "https://saju.ymstudio.co.kr";
export const PLAY_URL = "https://play.google.com/store/apps/details?id=kr.co.ymstudio.seol";

export const STEM_ORDER: StemKey[] = ["gap", "eul", "byeong", "jeong", "mu", "gi", "gyeong", "sin", "im", "gye"];

const COMBINE: Record<StemKey, StemKey> = {
  gap: "gi", gi: "gap", eul: "gyeong", gyeong: "eul", byeong: "sin", sin: "byeong", jeong: "im", im: "jeong", mu: "gye", gye: "mu",
};
const GENERATES: Record<ElementKey, ElementKey> = { wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood" };
const CONTROLS: Record<ElementKey, ElementKey> = { wood: "earth", earth: "water", water: "fire", fire: "metal", metal: "wood" };
const ELEMENT_NAME: Record<ElementKey, string> = { wood: "Wood", fire: "Fire", earth: "Earth", metal: "Metal", water: "Water" };

const fedBy = (e: ElementKey) => (Object.keys(GENERATES) as ElementKey[]).find((k) => GENERATES[k] === e)!;

export function dayMasterFacts(key: StemKey) {
  const p = DAY_MASTERS[key];
  const partner = DAY_MASTERS[COMBINE[key]];
  const sibling = STEM_ORDER.map((k) => DAY_MASTERS[k]).find((d) => d.element === p.element && d.key !== key)!;
  return {
    profile: p,
    partner,
    sibling,
    element: ELEMENT_NAME[p.element],
    polarity: p.yang ? "Yang" : "Yin",
    feeds: ELEMENT_NAME[GENERATES[p.element]],
    fedBy: ELEMENT_NAME[fedBy(p.element)],
    controls: ELEMENT_NAME[CONTROLS[p.element]],
  };
}

export const FAQ = [
  {
    q: "What is a Day Master in Korean saju?",
    a: "Your Day Master (ilgan) is the heavenly stem of the day you were born. Korean saju reads the whole birth chart from this one character, so it describes your core nature, how you love, and where you tend to struggle.",
  },
  {
    q: "How do I find my Day Master?",
    a: "It is calculated from your solar birth date with the traditional sexagenary calendar (manseryeok). Enter your birthday on Seol's page and it is worked out instantly. Birth time is not needed for the Day Master.",
  },
  {
    q: "Is Korean saju the same as Chinese BaZi?",
    a: "They share the same Four Pillars calendar math. Korean saju uses Korean names for the stems (Gap, Eul, Byeong and so on) and its own reading traditions, often told by a shaman (mudang) or a saju master.",
  },
  {
    q: "Which Day Masters are a natural match?",
    a: "Saju pairs stems that combine: Gap with Gi, Eul with Gyeong, Byeong with Sin, Jeong with Im, and Mu with Gye. A combination does not guarantee a good relationship, but it shows a strong pull between two people.",
  },
];
