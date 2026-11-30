import { Solar } from "lunar-javascript";
import { ZODIAC_2027, type Zodiac2027 } from "@/lib/newyear/zodiac-2027";

/**
 * 년생별 2027 신년운세 — "1990년생 2027년 운세" 같은 검색으로 들어오는 사람의 첫 화면용 (2026-11-30).
 *
 * 띠 페이지(/newyear/[slug])는 지지(띠) 하나만 본다. 년생 페이지는 여기에
 *  ① 태어난 해의 천간과 2027년 천간 정(丁火)의 관계(생·극·비화, 정임합·정계충)
 *  ② 2027년 나이대
 * 를 더해 같은 띠라도 출생 연도마다 다른 글이 되게 한다(검색 엔진은 비슷한 글을 낮게 본다).
 * 연주·납음은 직접 계산하지 않고 lunar-javascript 에서 가져온다(6월 1일 = 입춘 뒤라 그 해의 연주).
 * 웹 전용 — 앱인토스(정적 빌드)는 이 파일을 쓰지 않는다.
 */

export const BORN_YEAR_MIN = 1945;
export const BORN_YEAR_MAX = 2015;

const STEM_KO: Record<string, string> = {
  甲: "갑", 乙: "을", 丙: "병", 丁: "정", 戊: "무", 己: "기", 庚: "경", 辛: "신", 壬: "임", 癸: "계",
};
const BRANCH_KO: Record<string, string> = {
  子: "자", 丑: "축", 寅: "인", 卯: "묘", 辰: "진", 巳: "사", 午: "오", 未: "미", 申: "신", 酉: "유", 戌: "술", 亥: "해",
};
type Element = "木" | "火" | "土" | "金" | "水";
const STEM_ELEMENT: Record<string, Element> = {
  甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土", 己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水",
};
/** 천간 색으로 부르는 띠 이름(백말띠·황금돼지띠·흑호랑이띠 …) */
const COLOR: Record<Element, string> = { 木: "청", 火: "붉은 ", 土: "황금", 金: "백", 水: "흑" };

/** lunar-javascript 납음(간체) → 한글 읽기와 뜻 */
const NAYIN: Record<string, [string, string]> = {
  海中金: ["해중금", "바닷속의 금"], 炉中火: ["노중화", "화로 속의 불"], 大林木: ["대림목", "큰 숲의 나무"],
  路旁土: ["노방토", "길가의 흙"], 剑锋金: ["검봉금", "칼끝의 금"], 山头火: ["산두화", "산꼭대기의 불"],
  涧下水: ["간하수", "골짜기 아래의 물"], 城头土: ["성두토", "성벽 위의 흙"], 白蜡金: ["백랍금", "밀랍 같은 흰 금"],
  杨柳木: ["양류목", "버드나무"], 泉中水: ["천중수", "샘 속의 물"], 屋上土: ["옥상토", "지붕 위의 흙"],
  霹雳火: ["벽력화", "벼락의 불"], 松柏木: ["송백목", "소나무·잣나무"], 长流水: ["장류수", "길게 흐르는 물"],
  沙中金: ["사중금", "모래 속의 금"], 山下火: ["산하화", "산 아래의 불"], 平地木: ["평지목", "들판의 나무"],
  壁上土: ["벽상토", "벽 위의 흙"], 金箔金: ["금박금", "얇게 편 금"], 覆灯火: ["복등화", "등잔불"],
  天河水: ["천하수", "하늘의 은하수"], 大驿土: ["대역토", "큰길의 넓은 땅"], 钗钏金: ["차천금", "비녀·팔찌의 금"],
  桑柘木: ["상자목", "뽕나무"], 大溪水: ["대계수", "큰 시냇물"], 沙中土: ["사중토", "모래 속의 흙"],
  天上火: ["천상화", "하늘의 햇빛"], 石榴木: ["석류목", "석류나무"], 大海水: ["대해수", "큰 바다"],
};

/** 태어난 해 천간 오행과 2027년 천간 정(丁火)의 관계 */
type StemRelation = "support" | "peer" | "output" | "duty" | "wealth";
const RELATION_OF: Record<Element, StemRelation> = { 土: "support", 火: "peer", 木: "output", 金: "duty", 水: "wealth" };

const ELEMENT_KO: Record<Element, string> = { 木: "나무", 火: "불", 土: "흙", 金: "쇠", 水: "물" };

const RELATION_TEXT: Record<StemRelation, { title: string; text: (stemKo: string, stem: string, el: Element) => string }> = {
  support: {
    title: "올해 기운이 나를 살려 주는 해 (화생토)",
    text: (ko, s, el) =>
      `정미년의 불(丁火)이 내 해의 ${ELEMENT_KO[el]}(${s}·${ko})을 살려 주는 관계예요. 배움·문서·윗사람의 도움이 들어오기 쉬워요. 시험·계약·자격처럼 준비가 필요한 일을 올해 해 두면 좋아요.`,
  },
  peer: {
    title: "같은 기운이 만나는 해 (비화)",
    text: (ko, s) =>
      `정미년의 불(丁火)과 내 해의 불(${s}·${ko})이 같은 기운이에요. 자신감과 추진력이 붙는 대신 고집이 세지고 경쟁이 늘기 쉬워요. 혼자 밀어붙이기보다 같은 편을 만드는 쪽이 결과가 좋아요.`,
  },
  output: {
    title: "내 힘을 밖으로 쓰는 해 (목생화)",
    text: (ko, s) =>
      `내 해의 나무(${s}·${ko})가 정미년의 불(丁火)을 피워 주는 관계예요. 재능과 생각을 밖으로 꺼내기 좋은 해지만, 그만큼 에너지가 많이 나가요. 보여 주는 일은 늘리고 쉬는 시간은 일정에 먼저 넣어 두세요.`,
  },
  duty: {
    title: "책임과 시험이 커지는 해 (화극금)",
    text: (ko, s) =>
      `정미년의 불(丁火)이 내 해의 쇠(${s}·${ko})를 다듬는 관계예요. 책임·평가·규칙이 늘어 부담을 느끼기 쉽지만, 견디고 나면 자리가 한 단계 올라가는 해이기도 해요. 무리한 약속은 줄이고 맡은 일의 기록을 남겨 두세요.`,
  },
  wealth: {
    title: "결과와 돈을 손에 쥘 기회가 오는 해 (수극화)",
    text: (ko, s) =>
      `내 해의 물(${s}·${ko})이 정미년의 불(丁火)을 다스리는 관계예요. 결과·돈·성과를 챙길 기회가 보이는 대신 바빠지기 쉬워요. 욕심만큼 일을 벌이기보다 확실한 것부터 챙기세요.`,
  },
};

/** 천간끼리 특별한 관계(합·충) */
const STEM_SPECIAL: Record<string, string> = {
  壬: "임(壬)과 정(丁)은 서로 끌어당기는 천간합(정임합)이에요. 좋은 인연·협력 제안이 들어오기 쉬우니 사람을 만나는 자리를 피하지 마세요.",
  癸: "계(癸)와 정(丁)은 부딪히는 천간충(정계충)이에요. 감정이 앞서는 결정은 하루 미뤄 두면 손해를 줄일 수 있어요.",
  丁: "태어난 해와 2027년의 천간이 똑같이 정(丁)이에요. 비슷한 상황이 되풀이되기 쉬우니, 예전에 겪은 일에서 답을 찾아보세요.",
};

type AgeBand = { key: string; label: string; min: number; max: number; base: string; focus: Record<StemRelation, string> };

const AGE_BANDS: AgeBand[] = [
  {
    key: "student", label: "10대", min: 0, max: 19,
    base: "공부와 진로의 틀을 잡아 가는 나이예요. 부모님이 아이 운세를 함께 보는 경우가 많아요.",
    focus: {
      support: "배운 것이 잘 쌓이는 해예요. 좋은 선생님·책과의 인연을 놓치지 마세요.",
      peer: "친구 관계가 공부 의욕에 크게 영향을 줘요. 함께 공부할 친구를 곁에 두면 좋아요.",
      output: "그림·글·운동·발표처럼 표현하는 활동에서 재능이 드러나기 쉬워요.",
      duty: "시험·규칙이 부담으로 느껴질 수 있어요. 목표를 작게 나눠 주면 버티는 힘이 생겨요.",
      wealth: "용돈 관리처럼 작은 경제 습관을 들이기 좋은 해예요. 결과가 눈에 보이면 의욕이 붙어요.",
    },
  },
  {
    key: "20s", label: "20대", min: 20, max: 29,
    base: "첫 직장·첫 독립·연애처럼 '처음'이 많은 시기예요.",
    focus: {
      support: "자격증·공부·멘토처럼 나를 키워 주는 것에 투자하면 오래 남아요.",
      peer: "또래와 비교하며 조급해지기 쉬워요. 경쟁보다 함께할 동료를 찾는 쪽이 이득이에요.",
      output: "아이디어와 표현력이 살아나요. 포트폴리오·SNS처럼 나를 보여 주는 일을 시작해 보세요.",
      duty: "책임이 갑자기 커질 수 있어요. 버거워도 이 시기의 경험이 경력의 바탕이 돼요.",
      wealth: "수입이 생기는 만큼 지출도 늘기 쉬워요. 자동 저축부터 걸어 두세요.",
    },
  },
  {
    key: "30s", label: "30대", min: 30, max: 39,
    base: "일과 가정의 기반을 다지는 시기예요.",
    focus: {
      support: "윗사람·회사·가족의 도움을 받기 좋은 해예요. 혼자 끌어안지 말고 도움을 청하세요.",
      peer: "동업·협업 제안이 들어오기 쉬워요. 돈 이야기는 처음부터 분명히 해 두세요.",
      output: "부업·이직·새 프로젝트처럼 내 능력을 넓히고 싶은 마음이 커져요. 체력 배분도 함께 계획하세요.",
      duty: "승진·책임 있는 자리처럼 평가받을 일이 늘어요. 기록을 남겨 두면 인정받기 쉬워요.",
      wealth: "목돈을 모으거나 집·재테크를 고민하기 좋은 해예요. 무리한 대출은 피하세요.",
    },
  },
  {
    key: "40s", label: "40대", min: 40, max: 49,
    base: "맡은 것이 가장 많은 시기예요.",
    focus: {
      support: "공부를 다시 시작하거나 자격을 갖추기 좋아요. 문서·계약 운도 비교적 순해요.",
      peer: "주변 사람과 의견 충돌이 생기기 쉬워요. 고집보다 조율이 결과를 지켜 줘요.",
      output: "자녀·후배를 챙기느라 내 에너지가 많이 나가요. 쉬는 시간을 일정에 먼저 넣으세요.",
      duty: "직장·집안의 책임이 몰릴 수 있어요. 다 떠안기보다 나눠 맡기는 연습이 필요해요.",
      wealth: "수입을 늘릴 기회가 보이지만 지출도 커요. 노후 자금 계획을 한 번 점검해 보세요.",
    },
  },
  {
    key: "50s", label: "50대", min: 50, max: 59,
    base: "두 번째 인생을 준비하기 시작하는 시기예요.",
    focus: {
      support: "그동안 쌓은 경험을 인정받기 좋은 해예요. 배우고 싶던 것을 시작해도 늦지 않아요.",
      peer: "친구·동창과의 교류가 활력을 줘요. 다만 돈 거래는 피하는 게 좋아요.",
      output: "취미·재능 나눔처럼 하고 싶던 일을 밖으로 꺼내기 좋은 해예요.",
      duty: "건강 검진·집안 대소사처럼 미루면 안 되는 일이 생기기 쉬워요. 미리 챙기세요.",
      wealth: "퇴직·노후 자금 정리에 눈이 가는 해예요. 큰돈은 서두르지 말고 나눠서 결정하세요.",
    },
  },
  {
    key: "60s", label: "60대", min: 60, max: 69,
    base: "몸과 마음의 리듬을 챙기는 것이 가장 큰 운이 되는 시기예요.",
    focus: {
      support: "자녀·가족의 도움을 받기 좋은 해예요. 고마운 마음을 표현하면 관계가 더 따뜻해져요.",
      peer: "모임·동호회처럼 사람을 만나는 자리에서 기운을 얻어요.",
      output: "손주 돌봄·봉사처럼 베푸는 일이 많아져요. 무리하지 않는 선을 정해 두세요.",
      duty: "건강 관리가 올해의 숙제예요. 정기 검진과 가벼운 운동을 꾸준히 하세요.",
      wealth: "목돈 관리가 중요해요. 권유받은 투자는 가족과 상의한 뒤 결정하세요.",
    },
  },
  {
    key: "70s", label: "70대 이상", min: 70, max: 200,
    base: "편안함과 건강을 지키는 것이 가장 큰 복인 시기예요.",
    focus: {
      support: "가족의 보살핌이 두터운 해예요. 자주 연락하고 안부를 나누세요.",
      peer: "오랜 친구와의 만남이 큰 위로가 돼요.",
      output: "그동안의 지혜를 자녀·손주에게 전해 주기 좋은 해예요.",
      duty: "작은 몸의 신호도 그냥 넘기지 마세요. 낙상과 환절기 감기를 특히 조심하세요.",
      wealth: "재산 정리나 증여 같은 큰일은 서두르지 말고 가족과 충분히 상의하세요.",
    },
  },
];

export type BornYear2027 = {
  year: number;
  /** 2027년 연 나이(2027 − 출생 연도) */
  age: number;
  /** "庚午" */
  ganzhi: string;
  /** "경오" */
  ganzhiKo: string;
  stem: string;
  stemKo: string;
  element: Element;
  elementKo: string;
  /** "백말띠" */
  colorZodiac: string;
  nayin: { hanja: string; ko: string; meaning: string } | null;
  zodiac: Zodiac2027;
  stemRelation: { title: string; text: string; special: string | null };
  ageBand: { label: string; base: string; focus: string };
};

export function bornYearList(): number[] {
  const out: number[] = [];
  for (let y = BORN_YEAR_MIN; y <= BORN_YEAR_MAX; y += 1) out.push(y);
  return out;
}

export function getBornYear2027(year: number): BornYear2027 | null {
  if (!Number.isInteger(year) || year < BORN_YEAR_MIN || year > BORN_YEAR_MAX) return null;
  const eight = Solar.fromYmdHms(year, 6, 1, 12, 0, 0).getLunar().getEightChar();
  const stem = eight.getYearGan();
  const branch = eight.getYearZhi();
  const zodiac = ZODIAC_2027.find((z) => z.branch === branch);
  const element = STEM_ELEMENT[stem];
  if (!zodiac || !element) return null;

  const nayinRaw = eight.getYearNaYin();
  const nayinKo = NAYIN[nayinRaw];
  const relationKey = RELATION_OF[element];
  const age = 2027 - year;
  const band = AGE_BANDS.find((b) => age >= b.min && age <= b.max) ?? AGE_BANDS[AGE_BANDS.length - 1];

  return {
    year,
    age,
    ganzhi: stem + branch,
    ganzhiKo: STEM_KO[stem] + BRANCH_KO[branch],
    stem,
    stemKo: STEM_KO[stem],
    element,
    elementKo: ELEMENT_KO[element],
    colorZodiac: `${COLOR[element]}${zodiac.animal}띠`,
    nayin: nayinKo ? { hanja: nayinRaw, ko: nayinKo[0], meaning: nayinKo[1] } : null,
    zodiac,
    stemRelation: {
      title: RELATION_TEXT[relationKey].title,
      text: RELATION_TEXT[relationKey].text(STEM_KO[stem], stem, element),
      special: STEM_SPECIAL[stem] ?? null,
    },
    ageBand: { label: band.label, base: band.base, focus: band.focus[relationKey] },
  };
}
