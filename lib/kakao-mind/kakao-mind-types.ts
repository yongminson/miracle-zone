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
};

/** 결제 후 여는 부분 */
export type KakaoMindLocked = {
  /** 숨겨진 진짜 속마음 (2~4문단) */
  trueMind: string;
  /** 호감도를 올린/깎은 결정적 멘트 */
  keyLines: { quote: string; who: "partner" | "me"; effect: "up" | "down"; why: string }[];
  /** 지금 보낼 답장 3개 */
  replies: { tone: string; text: string; why: string }[];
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
