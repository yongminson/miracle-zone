// 2026-12-08: gpt-6 계열로 바꾼 뒤(11/14) 풀이마다 "알 수 없습니다 / 단정할 수 없습니다 / 참고만 하세요"
// 같은 회피 문장이 섞여 유료 결과가 비어 보였다. 프롬프트로 막고, 그래도 새어 나온 문장은 여기서 걸러 낸다.
// 면책 문구는 화면 맨 아래에 한 번만 둔다 — 본문에는 넣지 않는다.

const HEDGE_RE =
  /(확인할 수 없|판단할 수 없|판단하기 어렵|단정할 수 없|단정하기 어렵|단정 짓기 어렵|예측할 수 없|예측하지 못|알 수 없|알기 어렵|근거는 없|근거가 없|과학적으로 (검증|입증)|전문가와 상담|전문가의 (진료|상담|도움)|참고용|참고만|참고하되|재미로|한계가 있|볼 수는 없|잠정적|확정적으로|확정하기 어렵|정보만으로는|이것만으로는|만으로는 .{0,12}(어렵|없))/;

/** 문장 단위로 회피 문장을 뺀다. 남은 글이 너무 짧으면(minLen 미만) 원문을 그대로 돌려준다. */
export function stripHedges(v: unknown, minLen = 20): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return s;
  const kept = s
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !HEDGE_RE.test(sentence))
    .join(" ")
    .trim();
  return kept.length >= minLen ? kept : s;
}

/** 프롬프트에 붙이는 공통 금지 규칙 */
export const NO_HEDGE_RULES = `[말투·금지 규칙]
- "~해요/~입니다" 체로, 전통 해석에 따라 분명하게 단정해서 쓰세요. 장점과 주의점을 같이 말하세요.
- 다음 같은 회피·면책 문장은 절대 쓰지 마세요: "알 수 없습니다", "단정할 수 없습니다", "판단하기 어렵습니다", "예측할 수 없습니다", "~만으로는 어렵습니다", "과학적 근거는 없습니다", "참고만 하세요", "재미로 보세요", "전문가와 상담하세요", "해석에는 한계가 있습니다".
- 면책 문구는 화면 맨 아래에 따로 있으니 본문에는 한 번도 넣지 마세요.`;

/** 마크다운용 — 줄 구조(표·제목·목록)는 그대로 두고, 일반 문장 줄 안의 회피 문장만 뺀다. */
export function stripHedgesMarkdown(md: string): string {
  return md
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (!t || t.startsWith("|") || t.startsWith("#") || t.startsWith("<!--")) return line;
      const m = /^(\s*(?:[-*]\s+|\d+\.\s+)?)(.*)$/.exec(line);
      const prefix = m?.[1] ?? "";
      const body = m?.[2] ?? line;
      const sentences = body.split(/(?<=[.!?])\s+/);
      const kept = sentences.filter((sentence) => !HEDGE_RE.test(sentence));
      // 한 줄이 통째로 회피 문장이면 원래 줄을 둔다(목록 칸이 비지 않게)
      if (kept.length === 0) return line;
      return prefix + kept.join(" ");
    })
    .join("\n");
}
