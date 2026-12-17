// 신년 상세 풀이 영역 문장 ↔ 핵심 달 맞춤 검사 (12/17). 실행: npx tsx scripts/check-newyear-align.ts
import assert from "node:assert";
import { alignAreasToKeyMonths } from "../lib/newyear/newyear-keys";
// 오너 스크린샷(12/17) 그대로 — 핵심 달 돈 2·3, 인연 2·10, 일 4·5, 조심 4·9
const keys = { money: [2, 3], love: [2, 10], work: [4, 5] };
const areas = [
  { key: "money", summary: "올해는 재정적인 면에서 주변의 도움을 받을 수 있는 해입니다. 2월과 10월에는 뜻밖의 수입이 있을 수 있어, 경제적으로 안정감을 느낄 수 있습니다. 그러나 9월에는 지출이 늘 수 있으니 계획적인 소비가 필요합니다.", doThis: "2월에는 새로운 투자 기회를 탐색해 보세요.", avoid: "9월에는 불필요한 소비나 충동구매를 피하세요." },
  { key: "love", summary: "사람들과의 관계가 순조로운 해입니다. 특히 좋은 달인 2월과 10월에는 새로운 만남이나 관계 발전이 기대됩니다.", doThis: "2월에는 새로운 모임이나 취미 활동을 통해 사람들을 만나보세요.", avoid: "4월에는 감정적으로 몰입하지 않도록 주의하세요." },
  { key: "work", summary: "올해는 직장에서의 협력과 계약이 잘 이루어질 가능성이 큽니다. 특히 7월에는 문서 관련 업무가 순조롭게 진행됩니다. 다만 4월에는 과중한 업무로 인한 스트레스에 유의해야 합니다.", doThis: "7월에는 중요한 계약이나 프로젝트를 추진해 보세요.", avoid: "4월에는 무리한 업무 스케줄을 피하고 휴식을 취하세요." },
  { key: "health", summary: "4월에는 컨디션 관리가 필요합니다.", doThis: "매일 아침 스트레칭.", avoid: "4월에는 과로를 피하세요." },
];
const out = alignAreasToKeyMonths(areas, keys, [4, 9]);
const months = (s: string) => [...s.matchAll(/(?<!\d)(1[0-2]|[1-9])월/g)].map((m) => +m[1]);
for (const a of out.slice(0, 3)) {
  const allowed = [...keys[a.key as "money"], 4, 9];
  assert(months(a.summary + a.doThis + a.avoid).every((m) => allowed.includes(m)), a.key);
}
assert(out[2].summary.includes("무리하지 않는"), "work overlap caveat");
assert.deepStrictEqual(out[3], areas[3]);
console.log("검사 통과");
