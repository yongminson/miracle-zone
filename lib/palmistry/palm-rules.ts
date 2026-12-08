/**
 * 손금 풀이표 — 손금선 모양 → 전통 손금 해석·점수 (2026-12-08).
 *
 * 11/14 gpt-6 계열로 바꾼 뒤 AI 가 "사진만으로 확인할 수 없다 / 예측하지 못한다"만 써서
 * 1,900원 결과에 내용이 없었다(오너 발견). 관상(lib/physiognomy/maui-rules.ts)과 같은 구조로 바꿨다:
 * AI 는 사진에서 선의 모양만 고르고, 그 모양이 전통 손금에서 무슨 뜻인지·점수는 이 표가 정한다.
 * AI 는 이 표의 풀이를 글로 풀어 쓸 뿐이다. 같은 모양이면 늘 같은 해석·점수.
 * 건강은 "기력·생활 리듬"으로만 풀고, 병명·수명 숫자는 쓰지 않는다.
 */

export type PalmFeatures = {
  palmShape: "square" | "long";
  fingers: "long" | "short";
  lifeLength: "long" | "medium" | "short";
  lifeCurve: "wide" | "narrow";
  lifeDepth: "deep" | "normal" | "faint";
  lifeBreak: "none" | "some";
  headLength: "long" | "medium" | "short";
  headSlope: "straight" | "gentle" | "steep";
  headStart: "joined" | "separate";
  heartLength: "long" | "medium" | "short";
  heartEnd: "index" | "between" | "middle";
  heartShape: "curved" | "straight";
  heartBranches: "many" | "few";
  fatePresence: "clear" | "faint" | "none";
  fateStart: "wrist" | "lifeLine" | "center" | "outer";
  sunLine: "clear" | "faint" | "none";
};

export const PALM_OPTIONS: { [K in keyof PalmFeatures]: readonly PalmFeatures[K][] } = {
  palmShape: ["square", "long"],
  fingers: ["long", "short"],
  lifeLength: ["long", "medium", "short"],
  lifeCurve: ["wide", "narrow"],
  lifeDepth: ["deep", "normal", "faint"],
  lifeBreak: ["none", "some"],
  headLength: ["long", "medium", "short"],
  headSlope: ["straight", "gentle", "steep"],
  headStart: ["joined", "separate"],
  heartLength: ["long", "medium", "short"],
  heartEnd: ["index", "between", "middle"],
  heartShape: ["curved", "straight"],
  heartBranches: ["many", "few"],
  fatePresence: ["clear", "faint", "none"],
  fateStart: ["wrist", "lifeLine", "center", "outer"],
  sunLine: ["clear", "faint", "none"],
};

/** AI 에게 보여 줄 선택지 설명(사진에서 무엇을 보고 고르는지) */
export const PALM_OPTION_GUIDE: Record<keyof PalmFeatures, string> = {
  palmShape: "손바닥 모양 — square(가로세로가 비슷한 네모) | long(세로가 긴 직사각형)",
  fingers: "손가락 길이 — long(손바닥 세로 길이와 비슷하거나 김) | short(손바닥보다 확실히 짧음)",
  lifeLength: "생명선 길이 — long(손목 근처까지) | medium(손바닥 절반 이상) | short(절반 못 미침)",
  lifeCurve: "생명선 휘어짐 — wide(엄지 쪽 두툼한 부분을 크게 감쌈) | narrow(엄지에 바짝 붙음)",
  lifeDepth: "생명선 진하기 — deep | normal | faint",
  lifeBreak: "생명선 끊김·겹침 — none | some",
  headLength: "두뇌선 길이 — long(약지 아래 너머까지) | medium(중지~약지 아래) | short(중지 아래 전)",
  headSlope: "두뇌선 기울기 — straight(거의 가로로 곧음) | gentle(완만하게 내려감) | steep(손목 쪽으로 크게 내려감)",
  headStart: "두뇌선 시작 — joined(생명선과 붙어서 시작) | separate(떨어져서 시작)",
  heartLength: "감정선 길이 — long | medium | short",
  heartEnd: "감정선 끝 — index(검지 아래까지) | between(검지와 중지 사이) | middle(중지 아래에서 멈춤)",
  heartShape: "감정선 모양 — curved(위로 휘어 올라감) | straight(곧게 가로지름)",
  heartBranches: "감정선 잔가지 — many | few",
  fatePresence: "운명선(손목에서 중지로 올라가는 세로선) — clear | faint | none",
  fateStart: "운명선 시작 — wrist(손목 가운데) | lifeLine(생명선에서 갈라짐) | center(손바닥 중간부터) | outer(새끼손가락 쪽 아래 두툼한 부분). 운명선이 없으면 center",
  sunLine: "태양선(약지 아래로 내려오는 세로선) — clear | faint | none",
};

export type PalmArea = "hand" | "life" | "head" | "heart" | "fate" | "sun";
type Delta = { wealth?: number; love?: number; health?: number; career?: number };
type Rule = { label: string; reading: string; keyword: string; delta: Delta };

const PART_AREA: Record<keyof PalmFeatures, PalmArea> = {
  palmShape: "hand",
  fingers: "hand",
  lifeLength: "life",
  lifeCurve: "life",
  lifeDepth: "life",
  lifeBreak: "life",
  headLength: "head",
  headSlope: "head",
  headStart: "head",
  heartLength: "heart",
  heartEnd: "heart",
  heartShape: "heart",
  heartBranches: "heart",
  fatePresence: "fate",
  fateStart: "fate",
  sunLine: "sun",
};

/** 선 모양 → [보이는 모습, 전통 손금 풀이(장점과 주의점), 성향 키워드, 점수 가감] */
export const PALM_RULES: { [K in keyof PalmFeatures]: Record<PalmFeatures[K], Rule> } = {
  palmShape: {
    square: { label: "네모난 손바닥", reading: "손바닥이 네모난 손은 현실 감각과 끈기를 뜻합니다. 계획을 세워 꾸준히 쌓아 가는 힘이 강해 생활 기반이 단단한 편입니다. 다만 변화가 빠른 상황에서는 결정이 늦어질 수 있어요.", keyword: "현실감각", delta: { wealth: 4, career: 3, health: 2 } },
    long: { label: "세로로 긴 손바닥", reading: "세로로 긴 손바닥은 감수성과 상상력이 풍부한 손입니다. 사람의 마음을 잘 읽고 아이디어가 많지만, 생각이 많아 실행이 늦어지는 것은 조심하라고 봅니다.", keyword: "감수성", delta: { love: 4, career: 2 } },
  },
  fingers: {
    long: { label: "긴 손가락", reading: "손가락이 길면 꼼꼼하고 분석적인 성향으로 봅니다. 섬세한 일에서 실력을 발휘하지만, 사소한 것까지 신경 쓰다 지치기 쉬워요.", keyword: "꼼꼼함", delta: { career: 3, love: 1 } },
    short: { label: "짧은 손가락", reading: "손가락이 짧으면 큰 그림을 먼저 보고 빠르게 움직이는 행동파로 봅니다. 추진력이 장점이고, 세부 확인을 한 번 더 하면 실수가 줄어듭니다.", keyword: "행동력", delta: { career: 3, wealth: 2 } },
  },
  lifeLength: {
    long: { label: "손목까지 길게 이어진 생명선", reading: "생명선이 손목 가까이 길게 이어지면 기력이 오래가고 회복력이 좋은 손으로 봅니다. 큰 고비가 와도 다시 일어서는 힘이 있습니다.", keyword: "회복력", delta: { health: 6, career: 1 } },
    medium: { label: "알맞은 길이의 생명선", reading: "생명선이 손바닥 절반 이상 이어지면 기력이 안정된 손입니다. 무리하지 않고 생활 리듬을 지키면 꾸준히 힘을 유지합니다.", keyword: "안정감", delta: { health: 3 } },
    short: { label: "짧게 끝나는 생명선", reading: "전통 손금에서 생명선 길이는 수명이 아니라 기력을 쓰는 방식으로 봅니다. 짧은 생명선은 한 번에 힘을 몰아 쓰는 타입이라, 쉬는 시간을 일부러 챙겨야 오래 달릴 수 있어요.", keyword: "집중력", delta: { health: -2, career: 2 } },
  },
  lifeCurve: {
    wide: { label: "엄지 쪽을 크게 감싸는 생명선", reading: "생명선이 엄지 쪽을 넓게 감싸면 활동량이 많고 사람을 좋아하는 에너지형으로 봅니다. 연애와 대인관계에서도 따뜻한 기운을 줍니다.", keyword: "활력", delta: { health: 4, love: 3 } },
    narrow: { label: "엄지에 바짝 붙은 생명선", reading: "생명선이 엄지에 가깝게 붙으면 에너지를 아껴 쓰는 신중한 타입입니다. 조용히 실속을 챙기지만, 사람 많은 자리에서는 쉽게 지칠 수 있어요.", keyword: "신중함", delta: { wealth: 2, health: -1 } },
  },
  lifeDepth: {
    deep: { label: "진하고 뚜렷한 생명선", reading: "생명선이 진하고 뚜렷하면 체력과 의지가 강한 손입니다. 한번 마음먹은 일을 끝까지 버텨 내는 힘이 있습니다.", keyword: "끈기", delta: { health: 5, career: 2 } },
    normal: { label: "적당한 진하기의 생명선", reading: "생명선 진하기가 고르면 기력의 기복이 적은 편입니다. 무난하게 컨디션을 유지하는 손으로 봅니다.", keyword: "균형감", delta: { health: 2 } },
    faint: { label: "옅은 생명선", reading: "생명선이 옅으면 예민하고 섬세한 체질로 봅니다. 감각이 좋은 대신 피로가 쌓이기 쉬워, 잠과 식사 리듬을 지키는 것이 운을 지키는 길입니다.", keyword: "섬세함", delta: { health: -2, love: 2 } },
  },
  lifeBreak: {
    none: { label: "끊김 없이 이어진 생명선", reading: "생명선이 끊김 없이 이어지면 삶의 흐름이 크게 흔들리지 않는 손으로 봅니다.", keyword: "안정감", delta: { health: 3 } },
    some: { label: "중간에 끊기거나 겹친 생명선", reading: "생명선이 끊기거나 겹친 자리는 생활 환경이 크게 바뀌는 전환점으로 봅니다. 이사·이직 같은 변화가 오는데, 겹쳐 이어진 선은 변화 뒤에 다시 자리를 잡는다는 뜻이에요.", keyword: "전환점", delta: { health: -1, career: 2 } },
  },
  headLength: {
    long: { label: "길게 뻗은 두뇌선", reading: "두뇌선이 길면 생각이 깊고 여러 가능성을 따져 보는 전략가 타입입니다. 기획·분석 일에서 강점을 보이지만, 생각이 길어져 기회를 놓치지 않게 주의하세요.", keyword: "분석력", delta: { career: 5, wealth: 2 } },
    medium: { label: "알맞은 길이의 두뇌선", reading: "두뇌선이 알맞으면 생각과 실행의 균형이 좋은 손입니다. 현실적인 판단으로 일을 매듭짓는 힘이 있습니다.", keyword: "판단력", delta: { career: 3, wealth: 2 } },
    short: { label: "짧은 두뇌선", reading: "두뇌선이 짧으면 고민보다 행동이 빠른 직관형으로 봅니다. 결정이 빠른 것이 장점이고, 중요한 계약이나 큰돈은 한 번 더 따져 보면 좋습니다.", keyword: "직관력", delta: { career: 2, wealth: -1 } },
  },
  headSlope: {
    straight: { label: "곧게 가로지르는 두뇌선", reading: "두뇌선이 곧으면 현실적이고 논리적인 사고를 뜻합니다. 숫자·관리·실무에 강해 재물을 지키는 힘이 좋습니다.", keyword: "논리력", delta: { wealth: 4, career: 3 } },
    gentle: { label: "완만하게 내려가는 두뇌선", reading: "두뇌선이 완만하게 내려가면 현실 감각과 상상력을 함께 갖춘 손입니다. 아이디어를 현실로 옮기는 기획력이 있습니다.", keyword: "기획력", delta: { career: 4, love: 1 } },
    steep: { label: "손목 쪽으로 크게 내려가는 두뇌선", reading: "두뇌선이 크게 내려가면 상상력과 예술 감각이 뛰어난 손입니다. 창작·감성 분야에서 빛나지만, 기분에 따라 일의 속도가 달라지는 것은 조심하세요.", keyword: "창의력", delta: { career: 2, love: 3 } },
  },
  headStart: {
    joined: { label: "생명선과 붙어서 시작하는 두뇌선", reading: "두뇌선이 생명선과 붙어 시작하면 신중하고 주변을 배려하는 성향입니다. 안정된 환경에서 실력을 키우는 타입으로, 독립은 충분히 준비한 뒤가 좋습니다.", keyword: "신중함", delta: { wealth: 2, love: 1 } },
    separate: { label: "생명선과 떨어져 시작하는 두뇌선", reading: "두뇌선이 생명선과 떨어져 시작하면 독립심과 결단력이 강한 손입니다. 일찍 자기 길을 찾지만, 성급한 결정은 한 박자 늦추면 좋아요.", keyword: "독립심", delta: { career: 4 } },
  },
  heartLength: {
    long: { label: "길게 뻗은 감정선", reading: "감정선이 길면 정이 깊고 한번 마음을 주면 오래가는 사람입니다. 사랑에 헌신적이지만, 서운함도 오래 남는 편이에요.", keyword: "헌신", delta: { love: 5 } },
    medium: { label: "알맞은 길이의 감정선", reading: "감정선이 알맞으면 감정 표현이 자연스럽고 균형 잡힌 연애를 하는 손입니다.", keyword: "균형감", delta: { love: 3 } },
    short: { label: "짧은 감정선", reading: "감정선이 짧으면 감정보다 현실을 먼저 보는 쿨한 타입입니다. 연애에서 담백하지만, 마음을 말로 표현하는 연습을 하면 관계가 깊어집니다.", keyword: "담백함", delta: { love: -1, career: 2 } },
  },
  heartEnd: {
    index: { label: "검지 아래까지 이어진 감정선", reading: "감정선이 검지 아래까지 이어지면 이상이 높고 진지한 사랑을 원하는 손입니다. 좋은 인연을 만나면 안정된 결혼으로 이어지는 흐름으로 봅니다.", keyword: "진지함", delta: { love: 5 } },
    between: { label: "검지와 중지 사이로 끝나는 감정선", reading: "감정선이 검지와 중지 사이에서 끝나면 이성과 감정의 균형이 좋은 손입니다. 상대를 배려하면서도 자기 마음을 지킬 줄 알아 결혼운이 좋은 형으로 봅니다.", keyword: "배려", delta: { love: 6 } },
    middle: { label: "중지 아래에서 멈추는 감정선", reading: "감정선이 중지 아래에서 멈추면 자기 생각이 분명하고 실속을 챙기는 연애를 합니다. 표현이 부족해 보일 수 있으니 작은 말 한마디를 챙기세요.", keyword: "실속", delta: { love: 1, wealth: 2 } },
  },
  heartShape: {
    curved: { label: "위로 휘어 올라가는 감정선", reading: "감정선이 위로 휘어 오르면 감정 표현이 풍부하고 따뜻한 사람입니다. 연애에서 적극적이고 사람을 끄는 매력이 있습니다.", keyword: "따뜻함", delta: { love: 4 } },
    straight: { label: "곧게 가로지르는 감정선", reading: "감정선이 곧으면 감정을 차분하게 다스리는 이성적인 타입입니다. 믿음직하지만 무뚝뚝해 보일 수 있어요.", keyword: "차분함", delta: { love: 1, career: 2 } },
  },
  heartBranches: {
    many: { label: "잔가지가 많은 감정선", reading: "감정선에 잔가지가 많으면 인기가 많고 사람 사이 정이 풍부한 손입니다. 다만 마음이 여러 곳으로 흩어지지 않게 중심을 잡는 것이 중요합니다.", keyword: "인기", delta: { love: 3 } },
    few: { label: "깔끔한 감정선", reading: "감정선이 깔끔하면 한 사람에게 집중하는 일편단심형입니다. 관계가 단단하게 오래갑니다.", keyword: "일편단심", delta: { love: 3 } },
  },
  fatePresence: {
    clear: { label: "뚜렷한 운명선", reading: "운명선이 뚜렷하면 목표가 분명하고 한 분야에서 꾸준히 성과를 쌓는 손입니다. 직업운이 안정되고 나이가 들수록 자리가 단단해집니다.", keyword: "목표의식", delta: { career: 7, wealth: 4 } },
    faint: { label: "옅게 보이는 운명선", reading: "운명선이 옅으면 여러 경험을 거쳐 자기 길을 찾는 유연한 손입니다. 한 우물보다 경험을 넓힐수록 기회가 늘어나는 흐름이에요.", keyword: "유연함", delta: { career: 3, wealth: 2 } },
    none: { label: "운명선이 거의 보이지 않는 손", reading: "운명선이 거의 없는 손은 정해진 틀보다 스스로 길을 만드는 자유형으로 봅니다. 조직의 틀에 매이기보다 자기 방식으로 일할 때 운이 열립니다.", keyword: "자유로움", delta: { career: 2, love: 1 } },
  },
  fateStart: {
    wrist: { label: "손목 가운데에서 시작하는 운명선", reading: "운명선이 손목 가운데에서 시작하면 일찍부터 자기 진로를 정하고 스스로 개척하는 흐름입니다.", keyword: "자립심", delta: { career: 4, wealth: 2 } },
    lifeLine: { label: "생명선에서 갈라져 나온 운명선", reading: "운명선이 생명선에서 갈라지면 가족·가까운 사람의 도움을 발판으로 자리를 잡는 손입니다. 노력이 늦게라도 확실히 보상받는 형입니다.", keyword: "노력형", delta: { career: 3, wealth: 3 } },
    center: { label: "손바닥 중간부터 이어지는 운명선", reading: "운명선이 손바닥 중간부터 뚜렷해지면 중년 이후에 운이 크게 열리는 대기만성형으로 봅니다. 30대 중반 이후 쌓아 온 실력이 빛을 봅니다.", keyword: "대기만성", delta: { career: 3, wealth: 3 } },
    outer: { label: "새끼손가락 쪽 아래에서 시작하는 운명선", reading: "운명선이 새끼손가락 쪽 아래에서 시작하면 사람들의 지지와 인기로 성공하는 손입니다. 사람을 만나는 일에서 기회가 옵니다.", keyword: "인덕", delta: { career: 3, love: 2 } },
  },
  sunLine: {
    clear: { label: "뚜렷한 태양선", reading: "약지 아래 태양선이 뚜렷하면 재능이 인정받고 이름이 나는 손입니다. 재물운과 명예운이 함께 따라오는 좋은 표시로 봅니다.", keyword: "재능", delta: { wealth: 6, career: 3 } },
    faint: { label: "옅은 태양선", reading: "태양선이 옅게 보이면 재능이 차츰 드러나는 흐름입니다. 꾸준히 이어 가면 인정과 재물이 따라옵니다.", keyword: "잠재력", delta: { wealth: 3, career: 2 } },
    none: { label: "태양선이 보이지 않는 손", reading: "태양선이 없으면 화려한 명성보다 실속 있는 재물을 모으는 손으로 봅니다. 꾸준히 저축하고 관리할수록 재물이 쌓입니다.", keyword: "실속", delta: { wealth: 1 } },
  },
};

export type PalmReading = { part: keyof PalmFeatures; area: PalmArea; label: string; reading: string; keyword: string };

export function readPalm(f: PalmFeatures): {
  readings: PalmReading[];
  scores: { wealth: number; love: number; health: number; career: number };
  grade: "A+" | "A" | "B+" | "B" | "C";
  keywords: string[];
} {
  const total = { wealth: 0, love: 0, health: 0, career: 0 };
  const readings: PalmReading[] = [];
  (Object.keys(PALM_RULES) as (keyof PalmFeatures)[]).forEach((part) => {
    // 운명선이 없으면 시작점 풀이는 뺀다
    if (part === "fateStart" && f.fatePresence === "none") return;
    const rule = (PALM_RULES[part] as Record<string, Rule>)[f[part] as string];
    if (!rule) return;
    readings.push({ part, area: PART_AREA[part], label: rule.label, reading: rule.reading, keyword: rule.keyword });
    for (const [k, v] of Object.entries(rule.delta)) total[k as keyof typeof total] += v ?? 0;
  });
  // 기본점 + 가감×0.8, 52~95 (같은 모양 = 같은 점수)
  const clamp = (n: number) => Math.max(52, Math.min(95, Math.round(n)));
  const scores = {
    wealth: clamp(62 + total.wealth * 0.8),
    love: clamp(62 + total.love * 0.8),
    health: clamp(62 + total.health * 0.8),
    career: clamp(62 + total.career * 0.8),
  };
  const avg = (scores.wealth + scores.love + scores.health + scores.career) / 4;
  const grade = avg >= 82 ? "A+" : avg >= 76 ? "A" : avg >= 70 ? "B+" : avg >= 64 ? "B" : "C";
  const keywords = [...new Set(readings.map((r) => r.keyword))].slice(0, 5);
  return { readings, scores, grade, keywords };
}

/** AI 가 고른 값이 표에 없으면 가운데·무난한 값으로 */
export function normalizePalm(raw: unknown): PalmFeatures {
  const o = (raw ?? {}) as Record<string, unknown>;
  const fallback: PalmFeatures = {
    palmShape: "square", fingers: "long", lifeLength: "medium", lifeCurve: "wide", lifeDepth: "normal", lifeBreak: "none",
    headLength: "medium", headSlope: "gentle", headStart: "joined", heartLength: "medium", heartEnd: "between",
    heartShape: "curved", heartBranches: "few", fatePresence: "faint", fateStart: "center", sunLine: "faint",
  };
  const out = { ...fallback } as Record<string, string>;
  (Object.keys(PALM_OPTIONS) as (keyof PalmFeatures)[]).forEach((k) => {
    const options = PALM_OPTIONS[k] as readonly string[];
    const v = typeof o[k] === "string" ? (o[k] as string).trim() : "";
    if (options.includes(v)) out[k] = v;
  });
  return out as unknown as PalmFeatures;
}
