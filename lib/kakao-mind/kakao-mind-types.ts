/**
 * 카톡 속마음 — 카톡 대화 캡처로 보는 상대방 호감도·속마음 (2026-12-08).
 *
 * 무료: 호감도 %, 관계 온도 한 줄, 공유 카드.
 * 유료(2,900원): 숨은 속마음 · 호감도를 올린/깎은 결정적 멘트 · 지금 보낼 답장 3개.
 *
 * 캡처 사진과 대화 내용은 서버 어디에도 저장하지 않는다. AI 가 한 번에 무료·유료 분석을 다 만들고,
 * 유료 부분은 서버만 풀 수 있게 암호로 잠가(lib/kakao-mind/kakao-mind-seal.ts) 손님 기기에 맡긴다.
 * 결제가 확인되면 서버가 그 봉투를 풀어 준다. product_orders 에는 봉투의 지문(해시)만 남는다.
 */

export const KAKAO_MIND_PRODUCT_ID = "kakao_mind";
export const KAKAO_MIND_PRICE_WON = 2900;
/** 토스 미니앱 판매가(콘솔 공급가 2,700 + 부가세) — 토스 콘솔은 공급가로만 정할 수 있어 2,900원이 안 된다 */
export const KAKAO_MIND_TOSS_PRICE_WON = 2970;
export const KAKAO_MIND_ORDER_NAME = "카톡 속마음 잠금 해제";

/** 한 번에 올리는 캡처 수 */
export const KAKAO_MIND_MAX_IMAGES = 3;

export type KakaoMindRelation = "some" | "crush" | "couple" | "ex" | "friend";

/** 상황 한 줄(선택) 최대 글자 수 */
export const KAKAO_MIND_CONTEXT_MAX = 80;

/** 관계마다 점수 이름이 다르다 — 연인 싸움에 "호감도 35%" 는 어색하다 */
export const KAKAO_MIND_SCORE_LABEL: Record<KakaoMindRelation, string> = {
  some: "호감도",
  crush: "호감도",
  couple: "애정 온도",
  ex: "남은 마음",
  friend: "친밀도",
};

export const KAKAO_MIND_RELATIONS: { value: KakaoMindRelation; label: string }[] = [
  { value: "some", label: "썸" },
  { value: "crush", label: "짝사랑" },
  { value: "couple", label: "연인" },
  { value: "ex", label: "전 연인" },
  { value: "friend", label: "친구·기타" },
];

/** 무료로 보여 주는 부분 */
export type KakaoMindFree = {
  /** 상대방 호감도 0~100 */
  score: number;
  /** 관계 온도 한 줄 — 예) "미지근하지만 식지는 않은 36.5도" */
  temperature: string;
  /** 무료 한 줄 요약 */
  summary: string;
  /** 대화에서 읽은 상대 이름(표시용). 못 읽으면 "상대" */
  partner: string;
  /** 잠긴 결정적 멘트 개수 — 미리보기에 "결정적 멘트 3개" 처럼 보여 준다 */
  keyLineCount: number;
  /** (12/8 개선) AI 가 읽은 대화 줄 수 — 손님이 "제대로 읽었나" 가늠하게. 옛 결과에는 없다 */
  lineCount?: number;
  /** (12/8 개선) 대화가 짧아 판단 근거가 적다 — 결제 버튼 위에 먼저 알린다 */
  shortChat?: boolean;
  /** (12/8 개선) 계산으로 뽑은 대화 지표 일부(무료 미리보기) */
  metrics?: KakaoMindMetric[];
  /** (12/8 사주 결합) 두 사람 생일을 넣었을 때만 — 사주 궁합 점수·등급(계산, AI 아님) */
  saju?: { score: number; grade: string; partnerNick: string };
};

/** 사주 결합 — 한 사람의 타고난 카톡 기질(일간 고정 표) */
export type KakaoMindSajuPerson = {
  /** 예) 기토(己) */
  dayMaster: string;
  /** 예) 포근한 들판 */
  nick: string;
  zodiac: string;
  style: string;
  upset: string;
  works: string;
};

/** 사주 결합 — 궁합 엔진 계산 결과(AI 없음) */
export type KakaoMindSaju = {
  score: number;
  grade: string;
  stemRelation: "합" | "상생" | "같은 기운" | "상극";
  dayBranchRelation: "합" | "충" | "무난";
  relationLine: string;
  branchLine: string;
  me: KakaoMindSajuPerson;
  partner: KakaoMindSajuPerson;
  luckyDay: string;
  carefulDay: string;
};

/** 받아 적은 대화 한 줄 */
export type KakaoMindLine = { who: "partner" | "me"; text: string; time?: string };

/** 받아 적은 대화에서 계산한 지표 한 줄 — AI 감상이 아니라 숫자 */
export type KakaoMindMetric = {
  key: string;
  label: string;
  partner: string;
  me: string;
  /** 이 숫자가 뜻하는 것 한 줄(계산 규칙으로 만든 문장) */
  note: string;
};

/** 결제 후 여는 부분 */
export type KakaoMindLocked = {
  /** 숨겨진 진짜 속마음 (2~4문단) */
  trueMind: string;
  /** 호감도를 올린/깎은 결정적 멘트 */
  keyLines: { quote: string; who: "partner" | "me"; effect: "up" | "down"; why: string }[];
  /** 지금 보낼 답장 3개 */
  replies: { tone: string; text: string; why: string }[];
  /** (12/8 개선) AI 가 캡처에서 받아 적은 대화 — 손님이 직접 맞는지 확인한다. 옛 결과에는 없다 */
  transcript?: KakaoMindLine[];
  /** (12/8 개선) 계산한 대화 지표 전체 */
  metrics?: KakaoMindMetric[];
  /** (12/8 개선) 상대 말투 유형 한 줄 */
  pattern?: string;
  /** (12/8 개선) 지금 보내면 손해인 말 */
  avoid?: { text: string; why: string }[];
  /** (12/8 개선) 앞으로 며칠 이렇게 — 짧은 행동 안내 */
  nextStep?: string;
  /** (12/8 사주 결합) 계산 결과 */
  saju?: KakaoMindSaju;
  /** (12/8 사주 결합) 대화 속 신호를 두 사람 기질로 풀이한 글(AI) */
  sajuReading?: string;
};

/** 유료 결제에 쓰는 입력값 — 기기에 남고 서버로 간다(대화 원문은 암호 봉투 안에만 있다) */
export type KakaoMindInput = {
  /** 암호 봉투(서버만 풀 수 있다) */
  sealed: string;
  /** 다시 볼 때 무료 화면도 같이 되살리려고 */
  free: KakaoMindFree;
  relation: KakaoMindRelation;
  createdAt: string;
};

export type KakaoMindPaid = {
  input: KakaoMindInput;
  detail: KakaoMindLocked;
  reopened: boolean;
};
