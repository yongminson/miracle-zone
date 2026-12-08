/** Vercel · 서버 타임아웃 5분 (VIP 리포트 장시간 생성) */
export const maxDuration = 300;

import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { FREE_MODEL, aiOptions } from "@/lib/ai/models";
import type { VipCalendarType, VipGender } from "@/lib/saju/vip-types";
import { extractVipSajuData } from "@/lib/saju/vip-saju-data";
import { appendVipSymbolicAmulet } from "@/lib/saju/vip-symbolic-amulet";
import { stripHedgesMarkdown } from "@/lib/ai/hedge-filter";
import {
  resolveVipReportPublicUrlFromRequest,
  upsertVipOrderRow,
  VIP_ORDER_AMOUNT_WON,
} from "@/lib/payments/vip-order-supabase";
import { loadVipReport, saveVipReport } from "@/lib/payments/vip-report-store";
import {
  claimVipReportEntitlement,
  completeVipReportEntitlement,
  getVipReportEntitlementState,
  reclaimStaleVipReportEntitlement,
  releaseVipReportEntitlement,
  tossVipPaymentRef,
  webVipPaymentRef,
} from "@/lib/payments/vip-report-entitlement";
import { TOSS_IAP_PRODUCTS } from "@/lib/payments/toss-iap";
import { createSupabaseAdminClient } from "@/lib/supabase/admin-client";
import { hasValidAdminSession } from "@/lib/auth/admin-session";

// 2026-11-04: 제미나이 → OpenAI 로 통일(다른 기능은 모두 OpenAI라 키·요금 관리를 한 곳으로). 프롬프트·품질 검사·응답 형식은 그대로.
// 모델은 VIP_REPORT_OPENAI_MODEL 로 바꿀 수 있다. gpt-4.1-mini 는 2027-01-14 종료(2026-11-14 교체).
// 기본은 싼 모델(gpt-6-luna) — 오너 결정. 14장 2만 자를 쓰는데 유료 모델(terra)은 1건 약 200원, luna 는 약 20원이다.
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });
const VIP_REPORT_MODEL = process.env.VIP_REPORT_OPENAI_MODEL || FREE_MODEL;

type VipRequestBody = {
  name?: string;
  gender: VipGender;
  birthDate: string;
  birthTime?: string | null;
  mbti?: string | null;
  calendarType?: VipCalendarType;
  /** 결제 검증 완료 후 전달 — 있을 때만 `vip_orders`에 기록 */
  imp_uid?: string | null;
  /** Google Play 검증 API가 반환한 해시 기반 지급권 식별자 */
  paymentRef?: string | null;
  /** 앱인토스 서버 검증을 마친 주문 ID */
  tossOrderId?: string | null;
  phone_number?: string | null;
};

const GOOGLE_PAYMENT_REF_PATTERN = /^google:[a-f0-9]{64}$/;
const TOSS_ORDER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function resolveVipPayment(
  body: VipRequestBody,
): { paymentRef: string; expectedAmount: number } | null {
  const googleRef = typeof body.paymentRef === "string" ? body.paymentRef.trim() : "";
  if (GOOGLE_PAYMENT_REF_PATTERN.test(googleRef)) {
    return { paymentRef: googleRef, expectedAmount: VIP_ORDER_AMOUNT_WON };
  }

  const tossOrderId = typeof body.tossOrderId === "string" ? body.tossOrderId.trim() : "";
  if (TOSS_ORDER_ID_PATTERN.test(tossOrderId)) {
    return {
      paymentRef: tossVipPaymentRef(tossOrderId),
      expectedAmount: TOSS_IAP_PRODUCTS.vip_report.amountWon,
    };
  }

  const webPaymentId = typeof body.imp_uid === "string" ? body.imp_uid.trim() : "";
  if (webPaymentId) {
    return {
      paymentRef: webVipPaymentRef(webPaymentId),
      expectedAmount: VIP_ORDER_AMOUNT_WON,
    };
  }
  return null;
}

async function persistVipOrderRow(
  request: NextRequest,
  params: {
    imp_uid: string | null | undefined;
    user_name: string;
    phone_number: string | null | undefined;
  },
): Promise<void> {
  const imp = typeof params.imp_uid === "string" ? params.imp_uid.trim() : "";
  if (!imp) return;

  const supabaseAdmin = createSupabaseAdminClient();
  if (!supabaseAdmin) {
    console.error(
      "[vip_orders] 리포트 완료 단계: Supabase Admin 클라이언트 없음(SUPABASE_SERVICE_ROLE_KEY) — vip_orders upsert 생략",
    );
    return;
  }

  const report_url = resolveVipReportPublicUrlFromRequest(request);
  const phone =
    typeof params.phone_number === "string" && params.phone_number.trim() !== ""
      ? params.phone_number.trim()
      : null;

  const row = {
    user_name: params.user_name,
    phone_number: phone,
    imp_uid: imp,
    amount: VIP_ORDER_AMOUNT_WON,
    report_url,
    status: "completed",
  };

  const res = await upsertVipOrderRow(supabaseAdmin, row);
  if (!res.ok) {
    console.error("[vip_orders] 리포트 완료 단계 upsert 실패:", {
      message: res.message,
      code: res.code,
      imp_uid: imp,
    });
  }
}

function parseBirthParts(birthDate: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function normalizeMbti(raw: string | null | undefined): string | null {
  if (raw == null || String(raw).trim() === "") return null;
  const s = String(raw).trim().toUpperCase();
  if (!/^[EI][NS][FT][JP]$/.test(s)) return raw.trim();
  return s;
}

// ✨ 사주 인사이트 리포트 생성기 (OpenAI)
async function generateVipMarkdownReport(
  sajuData: ReturnType<typeof extractVipSajuData>,
  opts: { clientName: string; currentYear: number; mbti: string | null }
): Promise<string> {
  
  const generateText = async (content: string): Promise<string> => {
    const completion = await openai.chat.completions.create({
      model: VIP_REPORT_MODEL,
      messages: [{ role: "user", content }],
      ...aiOptions(10000, "none", 0.65),
    });
    return completion.choices[0]?.message?.content ?? "";
  };

  const mbtiInstruction = opts.mbti
    ? `사용자가 입력한 MBTI는 ${opts.mbti}입니다. 사주에서 읽히는 성향과 겹치는 점·다른 점을 짚어 성향 설명을 더 구체적으로 만드는 데 쓰세요.`
    : `사용자가 MBTI를 입력하지 않았으므로 MBTI나 서양 심리학을 언급하지 마세요.`;

  // 2026-12-08: AI 에게는 계산이 끝난 값만 보낸다. 예전엔 TODO 메모·hour:null 이 든 옛 달력 요약까지 보내서
  // "기존 요약에는 시주가 비어 있습니다", "세부 판단을 거친 결론이 아닙니다" 같은 말이 결제 리포트에 그대로 나왔다.
  const aiSajuData = {
    profile: sajuData.profile,
    solarDate: sajuData.mingpaCore.solarDate,
    lunarDate: sajuData.mingpaCore.lunarDate,
    calculated: {
      birthTimePrecision: sajuData.calculated.calculationMethod.birthTimePrecision,
      pillars: sajuData.calculated.pillars,
      dayMaster: sajuData.calculated.dayMaster,
      visibleElementCount: sajuData.calculated.visibleElementCount,
      daeun: sajuData.calculated.daeun,
    },
  };

  const prompt = `당신은 30년 경력의 명리학자이자, 고객 한 사람만을 위해 감정서를 쓰는 프리미엄 사주 상담가입니다.
아래 JSON에 실제로 존재하는 계산값만 사용하여 '명운 사주 인사이트 리포트'를 한국어 마크다운으로 작성하세요.

[내담자]
- 이름: ${opts.clientName}
- 기준 연도: ${opts.currentYear}년
- ${mbtiInstruction}
- 계산 데이터: ${JSON.stringify(aiSajuData, null, 2)}

[정확성과 안전 원칙]
1. calculated 객체의 값만 계산 결과로 사용합니다. null, TODO, 데이터에 없는 사건·날짜·용신은 만들지 않습니다.
2. 출생 시각이 없으면 시주를 쓰지 않습니다. 출생지를 받지 않아 진태양시 보정을 하지 않은 점, 절기 경계와 23시 전후에는 방식에 따라 차이가 날 수 있는 점을 제1장에 한 번 밝힙니다.
3. 용신은 자동 확정하지 않습니다. 오행 개수는 보이는 글자 분포 설명에만 쓰며 용신·행운색·처방으로 연결하지 않습니다.
4. 대운·연운은 그 시기에 강해지는 기운이 일·돈·관계에서 어떻게 나타나는지 분명하게 풀이하고, 잘 쓰는 법과 조심할 점을 함께 씁니다. 데이터에 없는 특정 날짜의 사건은 지어내지 않습니다.
5. 재물은 횡재·수익률을, 연애는 결혼·이별·재회 시기를, 직장은 합격·승진·퇴사 시기를 예언하지 않습니다. 주식·코인·부동산 같은 투자, 대출, 특정 금융상품을 권하거나 말리는 조언을 하지 않고, 수입을 만드는 행동과 지출·저축 습관으로만 씁니다.
6. 건강 장에서는 체질, 장기, 질환, 수명, 치료, 회복력을 사주로 판단하지 않습니다. 오직 수면·운동·검진·휴식·스트레스 점검 같은 일반적인 자기관리만 다룹니다.
7. 핵심 해석마다 실제 데이터 근거('일간 무토', '현재 무진 대운의 비견'처럼)를 짧게 붙이고, 명리학 전통 해석에 따라 "~한 사람입니다", "~하는 편이에요"처럼 분명하게 말합니다. 장점과 주의점을 함께 말합니다.
8. 같은 조언을 반복하지 말고 장마다 구체적인 상황, 판단 기준, 질문, 행동을 제시합니다. 막연한 격려와 공포·불안 자극은 금지합니다.
9. 부적은 서버가 참고용 부록으로 별도 추가하므로 본문에서 이미지·효능을 만들지 않습니다.
10. 숫자 범위에는 물결표를 쓰지 말고 '2023–2032년'처럼 en dash를 사용합니다. 표 안에 HTML이나 <br> 태그를 넣지 말고 한 셀은 짧은 문장과 세미콜론으로 구분합니다.
11. calculated, dayMaster, visibleElementCount, annualFlow 같은 JSON 필드명이나 구현 경로를 본문에 노출하지 않습니다. 근거는 '일간 경금', '현재 무인 대운의 편인'처럼 사람이 이해할 수 있는 한국어로만 씁니다.
12. 말투는 "~입니다/~해요" 체입니다. 다음 같은 유보·면책 표현은 본문에 절대 쓰지 않습니다: "점검해볼 수 있습니다", "~인지 살펴보세요", "단정이 아니라", "확정하기보다", "참고 자료로", "자기 관찰의 출발점", "알 수 없습니다", "판단하기 어렵습니다". 계산 기준(진태양시·절기 경계) 안내는 제1장에 한 번만 짧게 쓰고, 이용 안내 문구는 서버가 맨 끝에 붙이므로 본문에는 쓰지 않습니다.

[분량과 형식]
- 공백 제외 10,000–15,000자 안에서 14장 전체를 반드시 완결합니다. 18,000자를 넘기지 않습니다.
- 형식적인 환영 인사 대신 '## 먼저 읽는 핵심 답변'으로 시작하고, 성향·현재 대운·돈·일·관계의 핵심을 5개 bullet로 답합니다.
- 이어서 '## 목차'와 14개 장 목록을 출력합니다.
- 제2–12장은 2–3개 소제목, 구체 bullet, '이 장의 한 문장 결론'을 포함합니다.
- 재물·직장·연애·건강 장에는 유리한 패턴, 과해질 때의 위험, 현실 점검 질문, 바로 할 행동을 포함합니다.

[필수 표]
- 제1장: 년·월·일·시주의 간지, 천간 십성, 지지 십성, 오행.
- 제3장: 목·화·토·금·수의 visibleElementCount와 '용신 판정 아님' 안내.
- 제4장: daeun.periods 전체의 시작 나이·기간·간지·천간 십성과 현재 대운 강조.
- 제5장: daeun.annualFlow 5개년의 연도·간지·십성·관심 주제·활용·주의·준비 행동. 간지·십성 칸에는 각 연도의 annualFlow 값(그해 세운)을 그대로 쓰고, 대운이 바뀌는 해라도 대운 간지를 넣지 않습니다. 대운이 바뀌는 해는 관심 주제 칸에 '새 대운 시작'으로 따로 적습니다.
- 제13장: 7일·30일·90일·1년 실행 계획.
- 제14장: 강점 3개, 주의점 3개, 현재 대운 핵심 3개, 올해 행동 3개. 표 셀에는 세미콜론을 사용합니다.

[반드시 직접 답할 질문]
- 현재 대운은 언제 시작·종료되고 다음 대운은 언제 시작하는가.
- 재물: 벌기·지키기·쓰기 패턴, 계약·현금흐름·충동 위험과 점검표.
- 직장·사업: 강점이 쓰이는 역할, 환경, 리더십, 이직·사업 판단표.
- 연애: 끌림, 갈등, 경계선, 대화법, 관계 점검 기준.
- 건강: 생활 리듬, 스트레스 자각, 수면·운동·검진 체크리스트. 의학적 해석은 하지 않습니다.

[장 제목]

# 제 1장 내 명식과 계산 기준
# 제 2장 타고난 핵심 성향과 내면의 작동 방식
# 제 3장 오행 분포와 에너지 사용 설명서
# 제 4장 10년 대운 지도와 현재 위치
# 제 5장 앞으로 5년의 흐름과 준비 전략
# 제 6장 재물운: 돈을 벌고 지키는 방식
# 제 7장 직장운과 사업운: 나에게 맞는 역할과 환경
# 제 8장 연애운과 배우자 관계: 끌림·갈등·소통
# 제 9장 인간관계와 가족: 경계선과 신뢰의 기술
# 제 10장 건강운: 생활 리듬과 스트레스 관리
# 제 11장 반복되는 고민의 심리적 핵심
# 제 12장 중요한 선택을 위한 의사결정 가이드
# 제 13장 7일·30일·90일·1년 실행 계획
# 제 14장 핵심 요약과 이용 안내

마지막 줄에 정확히 '<!-- REPORT_COMPLETE -->'를 출력합니다.
`;

const requiredChapterNumbers = [1, 4, 5, 6, 7, 8, 10, 13, 14];
const requiredTopicWords = ["대운", "재물", "직장", "사업", "연애", "건강", "실행 계획"];
const meetsPremiumContract = (value: string) => {
  const normalized = value.replace(/\s/g, "");
  const hasChapters = requiredChapterNumbers.every((chapter) =>
    new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*{1,2})?(?:제\\s*)?${chapter}(?:\\s*장|[.、:])`, "m").test(value),
  );
  return (
    normalized.length >= 7500 &&
    normalized.length <= 24000 &&
    hasChapters &&
    requiredTopicWords.every((topic) => normalized.includes(topic.replace(/\s/g, ""))) &&
    normalized.includes("강점")
  );
};

const normalizeGeneratedMarkdown = (value: string) => {
  const cleaned = value
    .split("\n")
    .filter(
      (line) =>
        !/(?:calculated\.|visibleElementCount|annualFlow|dayMaster|stemTenGod|pillars\.)/i.test(line),
    )
    .join("\n")
    .replace(/<br\s*\/?\s*>/gi, " / ")
    .replace(/(\d)\s*~\s*(\d)/g, "$1–$2")
    .replace(/<!-- REPORT_COMPLETE -->\s*$/i, "")
    .trim();
  return `${cleaned}\n\n---\n\n## 이용 안내\n\n이 리포트는 입력 정보와 계산값을 바탕으로 생성형 AI를 활용해 작성한 자기이해용 참고 콘텐츠이며, 미래의 사건이나 결과를 보장하지 않습니다.\n\n의료·재무·법률·고용·관계 등 중요한 결정은 이 리포트만으로 판단하지 말고 상황에 맞는 관련 전문가와 확인해 주세요.`;
};

type SectionSpec = {
  id: string;
  chapters: number[];
  minLength: number;
  maxLength: number;
  instruction: string;
};

// 12/3: 3묶음(장 4–5개씩) → 6묶음(장 2–3개씩)으로 나눠 동시에 쓴다. 한 묶음이 7~8천 자라 2~5분 걸리던 것을
// 절반 길이로 줄여 기다리는 시간을 줄인다. 분량 기준(최소 합계 9,200자)은 그대로 나눠 가졌다.
const sectionSpecs: SectionSpec[] = [
  {
    id: "A1",
    chapters: [1, 2],
    minLength: 1700,
    maxLength: 6000,
    instruction:
      "먼저 읽는 핵심 답변과 숫자 목록 형태의 전체 목차(14개 장)를 먼저 쓰고, 제1장과 제2장만 작성하세요. 목차 항목에는 # 기호를 쓰지 마세요.",
  },
  {
    id: "A2",
    chapters: [3, 4, 5],
    minLength: 1800,
    maxLength: 6500,
    instruction:
      "인사말·핵심 답변·목차 없이 제3장부터 제5장까지만 작성하세요. 제3장 오행 표, 제4장 대운 표, 제5장 5개년 표를 빠짐없이 넣으세요.",
  },
  {
    id: "B1",
    chapters: [6, 7],
    minLength: 1600,
    maxLength: 6000,
    instruction:
      "인사말과 목차 없이 제6장과 제7장만 작성하세요. 재물·직장/사업의 현실적인 질문과 행동을 충분히 다루세요.",
  },
  {
    id: "B2",
    chapters: [8, 9],
    minLength: 1600,
    maxLength: 6000,
    instruction:
      "인사말과 목차 없이 제8장과 제9장만 작성하세요. 연애·관계의 현실적인 질문과 행동을 충분히 다루세요. 건강 장은 출력하지 마세요.",
  },
  {
    id: "C1",
    chapters: [11, 12],
    minLength: 1200,
    maxLength: 4500,
    instruction: "인사말과 목차 없이 제11장과 제12장만 작성하세요.",
  },
  {
    id: "C2",
    chapters: [13, 14],
    minLength: 1300,
    maxLength: 4500,
    instruction:
      "인사말과 목차 없이 제13장과 제14장만 작성하세요. 제13장 실행 계획과 제14장 네 가지 요약 항목을 끝까지 완결하세요.",
  },
];

const sectionHasAllChapters = (value: string, chapters: number[]) =>
  chapters.every((chapter) =>
    new RegExp(
      `^\\s*#{1,6}\\s*(?:\\*{1,2})?제\\s*${chapter}\\s*장`,
      "m",
    ).test(value),
  );

async function generateSection(spec: SectionSpec): Promise<string> {
  const marker = `SECTION_${spec.id}_COMPLETE`;
  // OpenAI 모델은 요청한 분량보다 짧게 쓰는 편이라(2026-11-04 시험: B·C 섹션이 기준의 80% 안팎) 목표를 기준보다 30% 높여 부탁한다. 검사 기준은 그대로.
  const targetMin = Math.round(spec.minLength * 1.3);
  const sectionPrompt = `${prompt}\n\n[분할 생성 최우선 지침]\n${spec.instruction}\n이 응답의 공백 제외 분량은 ${targetMin}–${spec.maxLength}자로 맞추고(짧으면 다시 쓰게 됩니다 — 장마다 소제목과 구체적인 예시·질문·행동을 충분히 쓰세요), 지정하지 않은 장은 출력하지 마세요. 각 장 제목은 반드시 '# 제 N장' 형식으로 쓰세요. 마지막 줄에는 정확히 '${marker}'를 출력하세요.`;

  const isValid = (value: string) => {
    const length = value.replace(/\s/g, "").length;
    return (
      length >= spec.minLength &&
      length <= spec.maxLength &&
      sectionHasAllChapters(value, spec.chapters)
    );
  };

  // 장 제목을 '**제11장**', '제 11 장.' 처럼 써도 '# 제 11장' 으로 고쳐 준다.
  // 2026-10-13 결제한 손님 리포트가 C 섹션 제목 형식 하나 때문에 통째로 실패했다(재시도는 분량 초과).
  const fixHeadings = (value: string) =>
    value
      .replace(marker, "")
      .replace(
        /^[ \t]*(?:#{1,6}[ \t]*)?(?:\*{1,2})?[ \t]*제[ \t]*(\d{1,2})[ \t]*장[ \t]*(?:\*{1,2})?[ \t]*[.:、]?[ \t]*(.*?)[ \t]*(?:\*{1,2})?[ \t]*$/gm,
        (_m, n: string, rest: string) => (spec.chapters.includes(Number(n)) ? `# 제 ${n}장 ${rest}`.trimEnd() : _m),
      )
      .trim();

  const attempts: string[] = [];
  const prompts = [
    sectionPrompt,
    `${sectionPrompt}\n\n[재작성]\n직전 응답은 분량·장 제목·완결 표식 중 하나가 누락됐습니다. 지정된 장 전체를 처음부터 다시 완결하세요.`,
    `${sectionPrompt}\n\n[마지막 재작성]\n각 장 제목은 반드시 '# 제 N장 제목' 한 줄로 쓰고, 공백 제외 ${spec.maxLength}자를 넘기지 마세요. 같은 내용을 반복하지 마세요.`,
  ];
  for (const p of prompts) {
    try {
      const raw = await generateText(p);
      const fixed = fixHeadings(raw);
      attempts.push(fixed);
      if (isValid(fixed)) return fixed;
    } catch (e) {
      // 한 번 실패해도 다음 시도로 — 결제한 손님 리포트는 끝까지 만들어야 한다
      console.error(`VIP AI 섹션 ${spec.id} 호출 실패:`, e instanceof Error ? e.message : e);
    }
  }

  // 세 번 모두 기준을 못 맞췄으면, 장이 다 있고 분량이 너무 동떨어지지 않은 것을 쓴다
  const acceptable = attempts.find((value) => {
    const length = value.replace(/\s/g, "").length;
    return length >= spec.minLength * 0.8 && length <= spec.maxLength * 1.3 && sectionHasAllChapters(value, spec.chapters);
  });
  console.error("VIP AI 프리미엄 섹션 품질 게이트 실패:", {
    section: spec.id,
    lengths: attempts.map((value) => value.replace(/\s/g, "").length),
    acceptedLoosely: !!acceptable,
  });
  if (acceptable) return acceptable;
  throw new Error(`VIP_REPORT_SECTION_${spec.id}_QUALITY_GATE_FAILED`);
}

// gpt-6 가 금지해도 섞어 쓰는 회피 문장은 줄 단위로 걸러 낸다(2026-12-08)
const generatedSections = (await Promise.all(sectionSpecs.map(generateSection))).map(stripHedgesMarkdown);
const currentDaeun = sajuData.calculated.daeun.current;
const currentDaeunLabel = currentDaeun
  ? `${currentDaeun.ganjiKorean} 대운(${currentDaeun.startYear}–${currentDaeun.endYear}년)`
  : "현재 대운 정보 없음";
// 2026-12-08: 예전 10장은 "이 장은 사주로 판단하지 않습니다"로 시작하는 일반 건강 체크리스트라 사주 내용이 하나도 없었다.
// 질환·장기·체질 판단은 여전히 하지 않고, 일간 오행으로 본 생활 리듬·스트레스 패턴만 계산된 값으로 쓴다(AI 아님).
const RHYTHM_BY_ELEMENT: Record<string, { nature: string; push: string; stress: string; recover: string[] }> = {
  목: {
    nature: "위로 뻗어 나가는 나무의 기운이라, 새 일을 벌이고 키워 가는 힘이 강해요",
    push: "하고 싶은 일이 많아 쉬는 시간까지 계획으로 채우기 쉬워요",
    stress: "계획이 막히거나 속도가 느려질 때 답답함과 짜증이 먼저 올라와요",
    recover: ["아침 햇빛을 받으며 15분 걷기", "몸을 길게 펴는 스트레칭으로 하루 시작하기", "할 일 목록을 '오늘 꼭 할 3가지'로 줄이기"],
  },
  화: {
    nature: "타오르는 불의 기운이라, 한번 몰입하면 누구보다 뜨겁게 밀어붙여요",
    push: "밤늦게까지 달리다가 한 번에 기운이 꺼지는 패턴이 생기기 쉬워요",
    stress: "인정받지 못하거나 분위기가 식으면 마음이 크게 흔들려요",
    recover: ["잠드는 시간을 먼저 고정하기", "저녁 9시 이후엔 자극적인 화면·대화 줄이기", "몰입한 날 다음엔 일부러 느린 일정 넣기"],
  },
  토: {
    nature: "넓은 땅의 기운이라, 묵묵히 버티고 끝까지 책임지는 힘이 강해요",
    push: "괜찮은 척 몰아서 일하고 몰아서 쉬는 리듬이 되기 쉬워요",
    stress: "걱정과 부담을 말하지 않고 안에 쌓아 두는 편이에요",
    recover: ["식사 시간을 일정하게 지키기", "하루 20분 가볍게 걷기", "쌓인 걱정을 한 사람에게 말로 꺼내 놓기"],
  },
  금: {
    nature: "단단한 쇠의 기운이라, 기준이 분명하고 일을 깔끔하게 끝맺는 힘이 강해요",
    push: "완벽하게 끝내려다 긴장을 풀지 못하고 하루를 마치기 쉬워요",
    stress: "기준이 무너지거나 일이 어수선해지면 예민해져요",
    recover: ["일을 끝내는 시간을 정해 두고 지키기", "깊은 호흡 5분으로 긴장 내려놓기", "주변 공간을 정리하며 머리 비우기"],
  },
  수: {
    nature: "깊은 물의 기운이라, 생각이 깊고 흐름을 읽는 힘이 뛰어나요",
    push: "생각이 밤까지 이어져 잠드는 시간이 자꾸 늦어지기 쉬워요",
    stress: "불확실한 일이 많아지면 혼자 생각에 잠겨 기운이 가라앉아요",
    recover: ["잠들기 전 떠오르는 생각을 종이에 적어 내려놓기", "하루 한 번 밖에 나가 몸을 움직이기", "고민은 혼자 오래 붙잡지 말고 기한을 정해 결론 내기"],
  },
};
const dayElement = sajuData.calculated.dayMaster.element;
const dayStemLabel = `${sajuData.calculated.dayMaster.stemKorean}${dayElement}`;
const rhythm = RHYTHM_BY_ELEMENT[dayElement] ?? RHYTHM_BY_ELEMENT["토"];
const safeHealthChapter = `# 제 10장 건강운: 생활 리듬과 스트레스 관리

### 10.1 타고난 생활 리듬

일간 ${dayStemLabel}은 ${rhythm.nature}. 그래서 ${rhythm.push}. ${currentDaeunLabel} 동안에는 맡은 일이 늘어나는 만큼 이 리듬이 더 또렷하게 드러나요.

### 10.2 스트레스가 쌓이는 방식

${rhythm.stress}. 이 신호가 2주 이상 이어지면 일을 더 밀어붙이기보다 쉬는 시간부터 먼저 잡는 것이 ${dayStemLabel} 일간에게 맞는 회복법이에요.

### 10.3 나에게 맞는 회복 습관

${rhythm.recover.map((item) => `- ${item}`).join("\n")}

| 기간 | 할 일 |
| --- | --- |
| 7일 | ${rhythm.recover[0]} |
| 30일 | 수면 시간과 피로한 날을 기록해 반복되는 조건 찾기 |
| 1년 | 나이에 맞는 정기 검진 일정을 달력에 넣고 지키기 |

**이 장의 한 문장 결론:** ${dayStemLabel} 일간은 ${rhythm.recover[0]}처럼 작은 리듬을 지킬 때 가장 오래 힘을 낼 수 있어요.`;
// 예전 3묶음 자리(1–5장 | 6–9장 | 10장 | 11–14장) 사이에만 구분선을 둔다
const [a1, a2, b1, b2, c1, c2] = generatedSections;
const sections = [`${a1}\n\n${a2}`, `${b1}\n\n${b2}`, safeHealthChapter, `${c1}\n\n${c2}`];
const text = sections.join("\n\n---\n\n");
console.log("VIP AI premium section lengths:", generatedSections.map((section) => section.length));

if (!meetsPremiumContract(text)) {
  const normalized = text.replace(/\s/g, "");
  console.error("VIP AI 프리미엄 품질 게이트 실패:", {
    length: normalized.length,
    chapters: requiredChapterNumbers.filter((chapter) =>
      new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*{1,2})?(?:제\\s*)?${chapter}(?:\\s*장|[.、:])`, "m").test(text),
    ),
    topics: requiredTopicWords.filter((topic) => normalized.includes(topic.replace(/\s/g, ""))),
    summaries: ["강점", "주의점", "현재대운", "올해행동"].filter((topic) => normalized.includes(topic)),
    hasExpertNotice: text.includes("관련 전문가"),
    hasFutureNotice: text.includes("미래를 보장하지"),
  });
  // 섹션마다 장·분량을 이미 확인했다. 전체 기준에서 조금 벗어나도(예: 조금 길다) 결제한 손님에게는 리포트를 준다.
  // 장이 빠졌거나 너무 짧을 때만 멈춘다.
  const hasEveryChapter = requiredChapterNumbers.every((chapter) =>
    new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*{1,2})?(?:제\\s*)?${chapter}(?:\\s*장|[.、:])`, "m").test(text),
  );
  if (!hasEveryChapter || normalized.length < 6000) throw new Error("VIP_REPORT_QUALITY_GATE_FAILED");
}
return normalizeGeneratedMarkdown(text);
}

/** 리포트를 2000자씩 줄 단위 JSON 으로 보낸다(웹·토스 화면이 읽는 형식 — 바꾸지 말 것) */
function streamMarkdown(markdown: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const chunkSize = 2000;
      for (let i = 0; i < markdown.length; i += chunkSize) {
        const chunk = markdown.slice(i, i + chunkSize);
        controller.enqueue(encoder.encode(JSON.stringify({ type: "chunk", text: chunk }) + "\n"));
      }
      controller.enqueue(encoder.encode(JSON.stringify({ type: "done" }) + "\n"));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as VipRequestBody;
    const { gender, birthDate, birthTime } = body;
    const currentYear = 2026;
    const clientName = typeof body.name === "string" && body.name.trim() !== "" ? body.name.trim() : "내담자";
    const mbti = normalizeMbti(body.mbti);

    if (!birthDate) return NextResponse.json({ success: false, error: "생년월일은 필수입니다." }, { status: 400 });
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ success: false, error: "AI API 키가 없습니다." }, { status: 500 });

    const parts = parseBirthParts(birthDate);
    if (!parts) return NextResponse.json({ success: false, error: "잘못된 날짜 형식입니다." }, { status: 400 });

    const calendarType = body.calendarType === "lunar" || body.calendarType === "lunar-leap" ? body.calendarType : "solar";

    let sajuData;
    try {
      sajuData = extractVipSajuData({
        ...parts,
        calendarType,
        gender,
        birthTimeRaw: birthTime ?? null,
        birthDateIso: birthDate.trim(),
        mbti,
      });
    } catch (e) {
      return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "명식 계산 실패" }, { status: 400 });
    }

    const payment = resolveVipPayment(body);
    const adminAuthorized = hasValidAdminSession(request);
    if (!payment && !adminAuthorized) {
      return NextResponse.json(
        { success: false, error: "검증된 결제 정보가 필요합니다." },
        { status: 402 },
      );
    }
    const supabaseAdmin = createSupabaseAdminClient();
    if (payment && !supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: "리포트 지급권 저장소를 확인할 수 없습니다." },
        { status: 503 },
      );
    }
    if (payment && supabaseAdmin) {
      const claimed = await claimVipReportEntitlement(
        supabaseAdmin,
        payment.paymentRef,
        payment.expectedAmount,
      );
      if (!claimed.ok) {
        // 같은 결제로 다시 온 경우 — 화면을 나가 리포트를 못 받은 손님
        const state = await getVipReportEntitlementState(supabaseAdmin, payment.paymentRef);
        if (state?.status === "completed") {
          const stored = await loadVipReport(supabaseAdmin, payment.paymentRef);
          if (stored) return streamMarkdown(stored);
        }
        if (state?.status === "processing") {
          // 서버가 아직 만드는 중이면 기다리게 하고, 6분 넘게 멈춰 있으면 다시 만든다(함수 최대 5분)
          const staleBefore = new Date(Date.now() - 6 * 60 * 1000).toISOString();
          const reclaimed = await reclaimStaleVipReportEntitlement(
            supabaseAdmin,
            payment.paymentRef,
            payment.expectedAmount,
            staleBefore,
          );
          if (!reclaimed.ok) {
            return NextResponse.json(
              { success: false, pending: true, error: "결제하신 리포트를 만드는 중이에요. 잠시 후 자동으로 이어서 받아요." },
              { status: 409 },
            );
          }
        } else {
          return NextResponse.json(
            { success: false, error: claimed.message },
            { status: 409 },
          );
        }
      }
    }

    let markdown: string;
    try {
      const generated = await generateVipMarkdownReport(sajuData, { clientName, currentYear, mbti });
      markdown = appendVipSymbolicAmulet(generated, `${clientName}|${birthDate}`).markdown;
    } catch (err: unknown) {
      if (payment && supabaseAdmin) {
        await releaseVipReportEntitlement(supabaseAdmin, payment.paymentRef);
      }
      console.error("VIP AI 처리 에러 원문:", err);
      const errorMessage = err instanceof Error ? err.message : "알 수 없는 오류";
      return NextResponse.json(
        { success: false, error: `리포트 생성 서버 에러: ${errorMessage}` },
        { status: 500 },
      );
    }

    if (payment && supabaseAdmin) {
      // 완성본을 먼저 보관한다 — 손님이 받기 전에 화면을 나가도 같은 결제로 다시 받을 수 있게
      await saveVipReport(supabaseAdmin, payment.paymentRef, markdown);
      await persistVipOrderRow(request, {
        imp_uid: payment.paymentRef.startsWith("toss:") ? null : body.imp_uid ?? payment.paymentRef,
        user_name: clientName,
        phone_number: body.phone_number,
      });

      const completed = await completeVipReportEntitlement(supabaseAdmin, payment.paymentRef);
      if (!completed.ok) {
        await releaseVipReportEntitlement(supabaseAdmin, payment.paymentRef);
        return NextResponse.json(
          { success: false, error: completed.message },
          { status: 503 },
        );
      }
    }

    return streamMarkdown(markdown);
  } catch (error: unknown) {
    console.error("서버 전체 에러:", error);
    const errorMessage = error instanceof Error ? error.message : "알 수 없는 오류";
    return NextResponse.json(
      { success: false, error: `서버 통신 에러: ${errorMessage}` },
      { status: 500 },
    );
  }
}
