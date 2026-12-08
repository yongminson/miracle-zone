import {
  calculateMatch,
  describeElementRelation,
  describeMatchDays,
  describeMatchFacts,
  type MatchPerson,
} from "@/lib/match/match-engine";
import type { NewYearCalendarType, NewYearGender } from "@/lib/newyear/newyear-types";
import type { KakaoMindSaju, KakaoMindSajuPerson } from "./kakao-mind-types";

/**
 * 카톡 속마음 × 사주 (2026-12-08).
 * 두 사람 생일을 넣으면 궁합 엔진(lib/match/match-engine.ts, AI 없음)으로 계산하고,
 * 일간(타고난 기질)마다 정해 둔 "카톡 말투 기질" 표를 붙인다.
 * AI 는 이 계산 결과를 받아 "대화 속 신호 ↔ 타고난 기질"을 이어서 풀이만 한다 —
 * 그냥 LLM 에 대화를 던지는 것과 달라지는 핵심이 여기다.
 */

/** 일간(태어난 날의 천간)별 카톡 말투 기질 — 명리 일간 성정을 메신저 행동으로 옮긴 고정 표 */
const STEM_CHAT: Record<string, { nick: string; style: string; upset: string; works: string }> = {
  甲: {
    nick: "곧은 큰 나무",
    style: "할 말은 직설적으로, 돌려 말하지 않아요. 계획·약속 이야기를 먼저 꺼내는 편이에요.",
    upset: "서운하면 말수가 줄고 짧게 끊어요. 자존심 때문에 먼저 '서운해'라고 잘 안 해요.",
    works: "체면을 세워 주면서 분명하게 말해 주는 것",
  },
  乙: {
    nick: "유연한 덩굴",
    style: "상대 반응을 보며 맞춰 가요. 부드럽게 돌려 말하고, 이모티콘으로 분위기를 살펴요.",
    upset: "서운해도 '괜찮아'라고 넘기고 속으로 쌓아 두다가 한 번에 거리를 둬요.",
    works: "먼저 안부를 묻고, 작은 것도 기억해 주는 것",
  },
  丙: {
    nick: "환한 태양",
    style: "반응이 크고 빨라요. ㅋㅋ·느낌표가 많고, 기분이 대화에 그대로 드러나요.",
    upset: "서운하면 바로 티를 내거나 확 식은 단답으로 바뀌어요. 대신 금방 풀려요.",
    works: "리액션을 크게 받아 주고, 칭찬을 아끼지 않는 것",
  },
  丁: {
    nick: "따뜻한 촛불",
    style: "세심하고 다정해요. 상대 기분을 먼저 챙기고, 늦은 밤 깊은 이야기를 잘 꺼내요.",
    upset: "상처를 오래 기억해요. 말로 따지기보다 답장 속도와 온도가 조용히 달라져요.",
    works: "감정을 알아봐 주는 한마디('오늘 힘들었지?')",
  },
  戊: {
    nick: "듬직한 산",
    style: "말수가 적고 무게가 있어요. 답장이 느려도 마음이 없는 게 아니라 원래 리듬이에요.",
    upset: "서운해도 잘 드러내지 않고 버티다가, 한계가 오면 단호하게 정리해요.",
    works: "재촉하지 않고 기다려 주는 것, 믿음을 보여 주는 것",
  },
  己: {
    nick: "포근한 들판",
    style: "현실적인 걸 잘 챙겨요(밥 먹었어? 언제 와?). 배려가 말보다 행동으로 나와요.",
    upset: "티 안 내고 혼자 생각을 정리해요. 'ㅇㅇ'·'그래'가 화가 아니라 정리 중일 때가 많아요.",
    works: "고맙다는 말을 구체적으로 해 주는 것",
  },
  庚: {
    nick: "단단한 바위",
    style: "결론부터 말하고 군더더기가 없어요. 단답이 기본값이라 차가워 보여도 의리가 깊어요.",
    upset: "서운하면 논리로 따지거나, 아예 대화를 끊고 시간을 가져요.",
    works: "돌려 말하지 말고 솔직하게, 사과는 짧고 분명하게",
  },
  辛: {
    nick: "빛나는 보석",
    style: "말 한마디의 뉘앙스에 민감해요. 맞춤법·말투가 깔끔하고 자기 기준이 분명해요.",
    upset: "작은 말에 상처받고 오래 곱씹어요. 겉으론 쿨한 척 답장을 줄여요.",
    works: "말투를 다정하게, 상대를 특별하게 대해 주는 것",
  },
  壬: {
    nick: "넓은 바다",
    style: "화제가 넓고 자유로워요. 답장 타이밍이 들쭉날쭉해도 대화가 이어지면 길게 가요.",
    upset: "서운하면 다른 일로 바쁜 척 거리를 둬요. 붙잡으면 더 멀어지는 타입이에요.",
    works: "자유를 존중하면서 가볍게 다시 말을 거는 것",
  },
  癸: {
    nick: "고요한 이슬비",
    style: "생각이 깊고 조심스러워요. 바로 답하기보다 한참 생각하고 길게 답하는 편이에요.",
    upset: "서운함을 말 대신 침묵으로 보여 줘요. 읽고 늦게 답하면 마음 정리 중일 수 있어요.",
    works: "다그치지 않고 '천천히 말해도 돼'라고 여지를 주는 것",
  },
};

const DAY_BRANCH_LINE: Record<KakaoMindSaju["dayBranchRelation"], string> = {
  합: "두 사람의 배우자 자리(일지)가 합 — 가까워질수록 편안해지는 인연이에요.",
  충: "두 사람의 배우자 자리(일지)가 충 — 끌리지만 가까워지면 부딪힘도 커서, 거리 조절이 중요해요.",
  무난: "두 사람의 배우자 자리(일지)는 무난 — 큰 부딪힘 없이 노력한 만큼 가까워지는 사이예요.",
};

/** 궁합 엔진 문장의 "나님의·나님이" → "나의·내가" (상대 이름이 "하나"처럼 끝나도 안 건드린다) */
const ME_JOSA: Record<string, string> = { 의: "나의", 이: "내가", 은: "나는", 을: "나를", 과: "나와", 와: "나와", "": "나" };
function fixMe(s: string): string {
  return s
    .replace(/(^|[^가-힣])나님(의|이|은|을|과|와)?/g, (_m, pre: string, j: string | undefined) => pre + ME_JOSA[j ?? ""])
    .replace(/(^|[^가-힣])나 배우자/g, "$1내 배우자");
}

export type KakaoSajuInput = { birthDate: string; calendarType: NewYearCalendarType; gender: NewYearGender };

const DATE_RE = /^(19|20)\d{2}-\d{2}-\d{2}$/;

/** 요청 본문에서 한 사람 생일을 꺼낸다 — 형식이 틀리면 null (사주 없이 분석) */
export function readSajuInput(raw: unknown): KakaoSajuInput | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const birthDate = typeof o.birthDate === "string" ? o.birthDate.trim() : "";
  if (!DATE_RE.test(birthDate)) return null;
  const calendarType: NewYearCalendarType =
    o.calendarType === "lunar" || o.calendarType === "lunar-leap" ? o.calendarType : "solar";
  const gender: NewYearGender = o.gender === "male" ? "male" : "female";
  return { birthDate, calendarType, gender };
}

/** 두 사람 사주 계산 → 화면용 결과 + AI 에게 줄 근거 글. 날짜가 틀리면 Error(한국어 문구) */
export function buildKakaoSaju(
  me: KakaoSajuInput,
  partner: KakaoSajuInput,
  partnerName: string,
): { saju: KakaoMindSaju; facts: string } {
  const a: MatchPerson = { name: "나", ...me };
  const b: MatchPerson = { name: partnerName || "상대", ...partner };
  const calc = calculateMatch(a, b);
  const days = describeMatchDays(calc, "나", b.name);

  const person = (side: typeof calc.a, stem: string | undefined): KakaoMindSajuPerson => {
    const chat = STEM_CHAT[stem ?? ""] ?? STEM_CHAT["戊"];
    return {
      dayMaster: `${side.dayMaster.korean}${side.dayMaster.element}(${side.dayMaster.hanja})`,
      nick: chat.nick,
      zodiac: side.zodiac,
      style: chat.style,
      upset: chat.upset,
      works: chat.works,
    };
  };
  const meSide = person(calc.a, calc.dayStems?.a);
  const partnerSide = person(calc.b, calc.dayStems?.b);

  const saju: KakaoMindSaju = {
    score: calc.score,
    grade: calc.grade,
    stemRelation: calc.stemRelation,
    dayBranchRelation: calc.dayBranchRelation,
    relationLine: fixMe(describeElementRelation(calc, "나", b.name)),
    branchLine: DAY_BRANCH_LINE[calc.dayBranchRelation],
    me: meSide,
    partner: partnerSide,
    luckyDay: fixMe(days.luckyDay),
    carefulDay: fixMe(days.carefulDay),
  };

  const facts =
    describeMatchFacts(calc, "나", b.name) +
    `\n[${b.name}의 카톡 기질 — ${partnerSide.dayMaster} ${partnerSide.nick}] 평소: ${partnerSide.style} / 서운할 때: ${partnerSide.upset} / 통하는 말: ${partnerSide.works}` +
    `\n[나의 카톡 기질 — ${meSide.dayMaster} ${meSide.nick}] 평소: ${meSide.style} / 서운할 때: ${meSide.upset}`;
  return { saju, facts };
}
