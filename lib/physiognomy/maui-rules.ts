/**
 * 관상 풀이표 — 얼굴 특징 → 마의상법 해석·점수 (2026-12-08).
 *
 * 11/14 gpt-6 계열로 바꾼 뒤 AI 가 "얼굴로 운을 단정"하는 문장을 피해, 관상 풀이가 설명만 늘어놓고 결론이 없었다.
 * 그래서 사주 엔진과 같은 구조로 바꿨다: AI 는 사진에서 특징만 고르고(눈꼬리·콧방울…),
 * 그 특징이 전통 관상에서 무슨 뜻인지·점수는 이 표가 정한다. AI 는 이 표의 풀이를 글로 풀어 쓸 뿐이다.
 * 같은 특징이면 늘 같은 해석·점수 — 결과가 들쭉날쭉하지 않는다.
 */

export type FaceFeatures = {
  faceShape: "round" | "oval" | "square" | "long" | "heart";
  forehead: "wide" | "medium" | "narrow";
  eyebrowThickness: "thick" | "medium" | "thin";
  eyebrowShape: "straight" | "arched" | "raised" | "down";
  eyeSize: "big" | "medium" | "small";
  eyeShape: "long" | "round";
  eyeTail: "up" | "level" | "down";
  noseBridge: "high" | "medium" | "low";
  noseTip: "round" | "sharp";
  nostril: "full" | "thin";
  mouthSize: "big" | "medium" | "small";
  mouthCorner: "up" | "level" | "down";
  lips: "thick" | "medium" | "thin";
  jaw: "round" | "square" | "pointed";
  cheekbone: "prominent" | "normal" | "flat";
};

export const FEATURE_OPTIONS: { [K in keyof FaceFeatures]: readonly FaceFeatures[K][] } = {
  faceShape: ["round", "oval", "square", "long", "heart"],
  forehead: ["wide", "medium", "narrow"],
  eyebrowThickness: ["thick", "medium", "thin"],
  eyebrowShape: ["straight", "arched", "raised", "down"],
  eyeSize: ["big", "medium", "small"],
  eyeShape: ["long", "round"],
  eyeTail: ["up", "level", "down"],
  noseBridge: ["high", "medium", "low"],
  noseTip: ["round", "sharp"],
  nostril: ["full", "thin"],
  mouthSize: ["big", "medium", "small"],
  mouthCorner: ["up", "level", "down"],
  lips: ["thick", "medium", "thin"],
  jaw: ["round", "square", "pointed"],
  cheekbone: ["prominent", "normal", "flat"],
};

type Delta = { wealth?: number; love?: number; health?: number; social?: number };
type Rule = { label: string; reading: string; keyword: string; delta: Delta };

/** 부위별 특징 → [보이는 모습, 마의상법 풀이, 성향 키워드, 점수 가감] */
export const RULES: { [K in keyof FaceFeatures]: Record<FaceFeatures[K], Rule> } = {
  faceShape: {
    round: { label: "둥근 얼굴형", reading: "얼굴이 둥글고 살집이 고르면 사람과 재물이 모여드는 원만한 상으로 봅니다. 인복이 두텁고 어디서든 미움받지 않습니다.", keyword: "원만함", delta: { love: 4, wealth: 3, social: 2 } },
    oval: { label: "갸름한 계란형 얼굴", reading: "계란형 얼굴은 삼정이 고르게 이어진 귀한 상으로, 귀인의 도움을 받아 큰 굴곡 없이 위로 올라가는 흐름으로 봅니다.", keyword: "균형감", delta: { wealth: 2, love: 2, health: 2, social: 3 } },
    square: { label: "각진 얼굴형", reading: "각진 얼굴은 실행력과 뚝심의 상입니다. 한번 정한 일은 끝까지 밀어붙여 자기 힘으로 터전을 일구는 사람으로 봅니다.", keyword: "추진력", delta: { social: 4, wealth: 3, health: 3 } },
    long: { label: "긴 얼굴형", reading: "얼굴이 길고 곧으면 목형(木形)의 기운으로, 배움과 기획에 강하고 시간이 갈수록 이름이 나는 상으로 봅니다.", keyword: "기획력", delta: { social: 3, wealth: 1 } },
    heart: { label: "이마가 넓고 턱이 갸름한 얼굴형", reading: "위가 넓고 아래가 갸름한 얼굴은 화형(火形)의 기운으로, 감각과 열정이 뛰어나 사람들의 시선을 끄는 상으로 봅니다.", keyword: "열정", delta: { love: 4, social: 2 } },
  },
  forehead: {
    wide: { label: "넓고 시원한 이마", reading: "이마(상정)가 넓고 시원하면 초년운이 밝고 윗사람·부모의 덕을 보는 상입니다. 머리가 좋고 배움이 빨라 일찍 기회를 잡습니다.", keyword: "총명함", delta: { social: 6, wealth: 3 } },
    medium: { label: "알맞은 넓이의 이마", reading: "이마가 알맞으면 초년의 기복이 적고 스스로 차근차근 길을 여는 상입니다. 무리 없이 실력을 쌓아 가는 흐름입니다.", keyword: "성실함", delta: { social: 3, wealth: 2 } },
    narrow: { label: "아담한 이마", reading: "이마가 아담하면 초년에는 남의 덕보다 자기 힘으로 개척하고, 중년 이후 노력한 만큼 운이 크게 트이는 대기만성의 상입니다.", keyword: "대기만성", delta: { wealth: 2, health: 2 } },
  },
  eyebrowThickness: {
    thick: { label: "짙은 눈썹", reading: "눈썹이 짙으면 의지가 강하고 형제·친구의 덕이 있는 상입니다. 사람을 이끄는 힘이 있어 주변에 따르는 이가 많습니다.", keyword: "의리", delta: { social: 5, health: 2 } },
    medium: { label: "적당한 눈썹", reading: "눈썹의 짙기가 알맞으면 감정과 이성이 균형을 이루어, 사람을 대할 때 치우침이 없는 상으로 봅니다.", keyword: "균형감", delta: { social: 2, love: 2 } },
    thin: { label: "옅은 눈썹", reading: "눈썹이 옅으면 섬세하고 감수성이 깊은 상입니다. 남에게 기대기보다 혼자 힘으로 일을 해내며, 예술적 감각이 있습니다.", keyword: "섬세함", delta: { love: 3 } },
  },
  eyebrowShape: {
    straight: { label: "곧게 뻗은 눈썹", reading: "눈썹이 곧게 뻗으면 원칙과 소신이 뚜렷한 상입니다. 말과 행동이 일치해 신뢰를 얻습니다.", keyword: "소신", delta: { social: 4 } },
    arched: { label: "완만하게 휜 눈썹", reading: "눈썹이 초승달처럼 완만하면 성품이 온화하고 사교성이 좋아 인복이 많은 상입니다.", keyword: "온화함", delta: { love: 4, social: 3 } },
    raised: { label: "끝이 올라간 눈썹", reading: "눈썹 끝이 위로 올라가면 결단이 빠르고 승부욕이 강한 리더의 상입니다. 기회가 오면 놓치지 않습니다.", keyword: "결단력", delta: { social: 5, wealth: 2 } },
    down: { label: "끝이 내려간 눈썹", reading: "눈썹 끝이 순하게 내려가면 인정이 많고 양보할 줄 아는 상입니다. 다만 남의 부탁을 거절 못 해 손해 보지 않도록 조심하라 합니다.", keyword: "다정함", delta: { love: 4 } },
  },
  eyeSize: {
    big: { label: "큰 눈", reading: "눈이 크면 감정 표현이 풍부하고 이성에게 인기가 많은 상입니다. 마음이 열려 있어 사람을 쉽게 끌어당깁니다.", keyword: "표현력", delta: { love: 6 } },
    medium: { label: "알맞은 크기의 눈", reading: "눈의 크기가 알맞으면 감정과 판단이 고르게 어우러진 상으로, 사람을 보는 눈이 정확합니다.", keyword: "판단력", delta: { love: 2, social: 2 } },
    small: { label: "작고 또렷한 눈", reading: "눈이 작고 또렷하면 신중하고 관찰력이 뛰어난 실속형의 상입니다. 겉보다 속이 깊어 재물을 차곡차곡 모읍니다.", keyword: "신중함", delta: { wealth: 4, health: 1 } },
  },
  eyeShape: {
    long: { label: "가로로 긴 눈매", reading: "눈매가 가로로 길면 봉황의 눈에 가까워 지혜와 안목이 깊고, 귀인을 만나 이름을 떨치는 상으로 봅니다.", keyword: "안목", delta: { social: 5, wealth: 3 } },
    round: { label: "동그란 눈매", reading: "눈매가 동그라면 순수하고 호기심이 많으며 정이 깊은 상입니다. 사람들이 편하게 다가옵니다.", keyword: "순수함", delta: { love: 4 } },
  },
  eyeTail: {
    up: { label: "살짝 올라간 눈꼬리", reading: "눈꼬리가 살짝 올라가면 자신감과 결단력이 있어 승부처에서 강한 상입니다. 목표를 세우면 끝까지 갑니다.", keyword: "자신감", delta: { wealth: 3, social: 3 } },
    level: { label: "수평에 가까운 눈꼬리", reading: "눈꼬리가 수평이면 감정 기복이 적고 마음이 안정된 상입니다. 위기에도 흔들리지 않아 오래 신뢰받습니다.", keyword: "침착함", delta: { health: 3, social: 2 } },
    down: { label: "순하게 내려간 눈꼬리", reading: "눈꼬리가 순하게 내려가면 온화하고 인기가 많은 상입니다. 이성의 마음을 편하게 하지만, 마음이 약해지지 않게 중심을 잡으라 합니다.", keyword: "친근함", delta: { love: 5 } },
  },
  noseBridge: {
    high: { label: "높고 곧은 콧대", reading: "콧대(연상·수상)가 높고 곧으면 자존심과 주관이 뚜렷하고, 중년에 지위가 올라가는 관록의 상입니다.", keyword: "자존심", delta: { social: 4, wealth: 3 } },
    medium: { label: "반듯한 콧대", reading: "콧대가 반듯하면 중년운이 고르게 이어져, 큰 굴곡 없이 자리를 지키는 상입니다.", keyword: "안정감", delta: { wealth: 2, social: 2 } },
    low: { label: "낮고 부드러운 콧대", reading: "콧대가 부드러우면 고집보다 융화를 아는 상입니다. 함께 일하는 사람 덕에 재물이 들어옵니다.", keyword: "협동심", delta: { love: 2, wealth: 1 } },
  },
  noseTip: {
    round: { label: "둥글고 도톰한 코끝", reading: "코끝(준두)이 둥글고 도톰하면 재물이 들어오면 새지 않고 쌓이는 부자의 상입니다. 마의상법에서 가장 귀하게 치는 코입니다.", keyword: "재물복", delta: { wealth: 10 } },
    sharp: { label: "날렵한 코끝", reading: "코끝이 날렵하면 분석력이 뛰어나 돈 버는 감각이 예리한 상입니다. 다만 쓸 때도 과감하니 지출 관리를 하라 합니다.", keyword: "분석력", delta: { wealth: 3 } },
  },
  nostril: {
    full: { label: "도톰한 콧방울", reading: "콧방울(난대·정위)이 도톰하면 번 돈을 지키는 힘이 강한 상입니다. 곳간이 단단해 나이가 들수록 재산이 붙습니다.", keyword: "알뜰함", delta: { wealth: 6 } },
    thin: { label: "얇은 콧방울", reading: "콧방울이 얇으면 씀씀이가 시원하고 베풀 줄 아는 상입니다. 들어온 돈이 새지 않게 저축 습관을 들이라 합니다.", keyword: "너그러움", delta: { love: 2 } },
  },
  mouthSize: {
    big: { label: "큰 입", reading: "입이 크면 포부가 크고 사교적이어서 활동 무대가 넓은 상입니다. 사람을 모으는 힘으로 큰일을 합니다.", keyword: "포부", delta: { social: 5, wealth: 2 } },
    medium: { label: "알맞은 크기의 입", reading: "입 크기가 알맞으면 말과 행동의 균형이 좋아 실수가 적은 상입니다.", keyword: "절제", delta: { social: 2, health: 2 } },
    small: { label: "아담한 입", reading: "입이 아담하면 말을 아끼고 신중하며 실속을 챙기는 상입니다. 한마디에 무게가 있습니다.", keyword: "신중함", delta: { health: 2, wealth: 2 } },
  },
  mouthCorner: {
    up: { label: "올라간 입꼬리", reading: "입꼬리가 올라간 앙월구(仰月口)는 복과 인복을 부르는 상입니다. 말년이 평안하고 웃음이 끊이지 않습니다.", keyword: "긍정", delta: { love: 5, social: 4, health: 2 } },
    level: { label: "수평에 가까운 입꼬리", reading: "입꼬리가 수평이면 감정을 쉽게 드러내지 않는 담담한 상입니다. 믿음직해 보이지만, 미소를 더하면 복이 더 들어온다고 합니다.", keyword: "담담함", delta: { social: 2 } },
    down: { label: "내려간 입꼬리", reading: "입꼬리가 내려가면 고집과 완벽주의가 있는 상입니다. 관상에서는 웃는 습관이 이 기운을 복으로 바꾼다고 봅니다.", keyword: "완벽주의", delta: { health: 1 } },
  },
  lips: {
    thick: { label: "도톰한 입술", reading: "입술이 도톰하면 정이 많고 애정이 깊으며 식복이 있는 상입니다. 사랑하는 사람에게 헌신합니다.", keyword: "다정함", delta: { love: 5, health: 3 } },
    medium: { label: "적당한 두께의 입술", reading: "입술 두께가 알맞으면 감정과 이성이 조화로워, 관계를 오래 이어 가는 상입니다.", keyword: "조화", delta: { love: 3, social: 1 } },
    thin: { label: "얇은 입술", reading: "입술이 얇으면 언변이 좋고 이성적인 상입니다. 판단이 정확하지만 차갑게 보이지 않도록 말에 온기를 더하라 합니다.", keyword: "언변", delta: { social: 3 } },
  },
  jaw: {
    round: { label: "둥근 턱", reading: "턱(하정·지각)이 둥글고 원만하면 말년복과 가정운이 좋은 상입니다. 나이 들수록 집안이 편안해집니다.", keyword: "포용력", delta: { health: 5, love: 3 } },
    square: { label: "각진 턱", reading: "턱이 각지고 단단하면 지구력과 책임감이 강하고, 집과 땅(전택)을 지키는 힘이 있는 상입니다.", keyword: "책임감", delta: { wealth: 5, health: 4 } },
    pointed: { label: "갸름한 턱", reading: "턱이 갸름하면 감각과 예술성이 뛰어난 상입니다. 다만 말년을 위해 일찍부터 기반을 다져 두라 합니다.", keyword: "감각", delta: { love: 3 } },
  },
  cheekbone: {
    prominent: { label: "도드라진 광대", reading: "광대(권골)가 도드라지면 권력과 추진력의 상으로, 사회에서 자기 몫을 확실히 챙기며 성취를 이룹니다.", keyword: "리더십", delta: { social: 6, wealth: 2 } },
    normal: { label: "자연스러운 광대", reading: "광대가 자연스러우면 자기주장과 협력이 균형을 이루는 상으로 봅니다.", keyword: "협력", delta: { social: 2 } },
    flat: { label: "완만한 광대", reading: "광대가 완만하면 앞에 나서기보다 조화를 이루는 상입니다. 다툼 없이 사람을 얻습니다.", keyword: "조화", delta: { love: 2 } },
  },
};

export type FaceTypeInfo = { name: string; desc: string };

/** 관상 유형 — 특징 조합으로 정한다(위에서부터 먼저 맞는 것) */
export function pickFaceType(f: FaceFeatures): FaceTypeInfo {
  if (f.eyeShape === "long" && f.eyeTail === "up")
    return { name: "봉황형", desc: "가로로 길고 끝이 올라간 눈매 — 지혜와 기품으로 높은 자리에 오르는 귀한 상" };
  if (f.noseBridge === "high" && f.forehead === "wide")
    return { name: "용형", desc: "넓은 이마와 높은 콧대 — 큰 뜻을 품고 이름을 떨치는 상" };
  if (f.eyebrowThickness === "thick" && (f.cheekbone === "prominent" || f.jaw === "square"))
    return { name: "호랑이형", desc: "짙은 눈썹과 단단한 골격 — 카리스마로 무리를 이끄는 상" };
  if (f.mouthSize === "big" && f.eyebrowThickness === "thick")
    return { name: "사자형", desc: "큰 입과 짙은 눈썹 — 배포가 크고 사람을 모으는 상" };
  if (f.noseTip === "round" && f.nostril === "full")
    return { name: "복두꺼비형", desc: "도톰한 코끝과 콧방울 — 재물이 모이고 쌓이는 부자의 상" };
  if (f.jaw === "round" && f.faceShape === "round")
    return { name: "거북형", desc: "둥근 얼굴과 원만한 턱 — 복과 수명이 길고 말년이 편안한 상" };
  if (f.faceShape === "long" || (f.noseBridge === "high" && f.jaw === "pointed"))
    return { name: "학형", desc: "길고 곧은 얼굴선 — 청렴하고 학식이 깊어 존경받는 상" };
  if (f.eyeSize === "big" || f.mouthCorner === "up" || f.lips === "thick")
    return { name: "연꽃형", desc: "또렷한 눈과 부드러운 입매 — 맑은 기운으로 사람을 끌어당기는 상" };
  return { name: "학형", desc: "단정하고 곧은 이목구비 — 차분한 품격으로 신뢰를 얻는 상" };
}

export type FaceReading = {
  part: keyof FaceFeatures;
  label: string;
  reading: string;
  keyword: string;
};

export function readFace(f: FaceFeatures): {
  readings: FaceReading[];
  scores: { wealth: number; love: number; health: number; social: number };
  faceType: FaceTypeInfo;
  keywords: string[];
} {
  // 기본점 + 가감×0.7 — 특징이 한쪽으로 몰려도 95를 넘지 않게(같은 특징=같은 점수)
  const total = { wealth: 0, love: 0, health: 0, social: 0 };
  const base = { wealth: 60, love: 60, health: 63, social: 60 };
  const readings: FaceReading[] = [];
  (Object.keys(RULES) as (keyof FaceFeatures)[]).forEach((part) => {
    const table = RULES[part] as Record<string, Rule>;
    const rule = table[f[part] as string];
    if (!rule) return;
    readings.push({ part, label: rule.label, reading: rule.reading, keyword: rule.keyword });
    for (const [k, v] of Object.entries(rule.delta)) total[k as keyof typeof total] += v ?? 0;
  });
  const clamp = (n: number) => Math.max(52, Math.min(95, Math.round(n)));
  const keywords = [...new Set(readings.map((r) => r.keyword))].slice(0, 5);
  return {
    readings,
    scores: {
      wealth: clamp(base.wealth + total.wealth * 0.7),
      love: clamp(base.love + total.love * 0.7),
      health: clamp(base.health + total.health * 0.7),
      social: clamp(base.social + total.social * 0.7),
    },
    faceType: pickFaceType(f),
    keywords,
  };
}

/** AI 가 고른 값이 표에 없으면 가운데 값으로 */
export function normalizeFeatures(raw: unknown): FaceFeatures {
  const o = (raw ?? {}) as Record<string, unknown>;
  const out = {} as Record<string, string>;
  (Object.keys(FEATURE_OPTIONS) as (keyof FaceFeatures)[]).forEach((k) => {
    const options = FEATURE_OPTIONS[k] as readonly string[];
    const v = typeof o[k] === "string" ? (o[k] as string).trim().toLowerCase() : "";
    out[k] = options.includes(v) ? v : options.includes("medium") ? "medium" : options.includes("normal") ? "normal" : options.includes("level") ? "level" : options[0];
  });
  return out as unknown as FaceFeatures;
}
