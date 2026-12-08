import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { FREE_MODEL, aiOptions } from "@/lib/ai/models";
import { NO_HEDGE_RULES, stripHedges } from "@/lib/ai/hedge-filter";
import { createClient } from "@supabase/supabase-js";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const supabase = createClient(supabaseUrl, supabaseKey);

const RESPONSE_FORMAT = `
{
  "type": "길몽 또는 흉몽 또는 일반몽 또는 태몽",
  "score": 85, 
  "summary": "꿈의 전반적인 의미 1줄 요약",
  "details": "꿈에 나온 상징 하나하나의 전통 해몽 뜻과 지금 상황에 주는 의미 (5~6문장)",
  "actionGuide": "이 꿈을 꾼 후 해야 할 행동 지침 1줄 (예: 당장 로또를 사세요, 오늘 하루는 말을 조심하세요 등)"
}
🚨 [주의] score는 0부터 100 사이의 숫자입니다. 반드시 JSON 형식으로 출력하세요.
`;

const SYSTEM_PROMPT = `당신은 최고급 철학관 원장이자, 꿈의 상징을 완벽하게 분석하는 해몽 전문가입니다.
사용자가 입력한 꿈의 내용을 분석하여, 이것이 재물운/행운을 부르는 '길몽'인지, 조심해야 할 '흉몽'인지 명확하게 구분하세요.
전통 해몽 풀이에 따라 "이 꿈은 ~를 뜻해요"처럼 분명하게 말하고, 좋은 점과 조심할 점을 같이 알려 주세요.
"꿈은 미래를 예언하지 않는다", "확정적으로 말하기 어렵다" 같은 말은 쓰지 마세요.
반드시 JSON 포맷으로 응답해야 합니다.

${NO_HEDGE_RULES}`;

export async function POST(request: NextRequest) {
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "API 키가 설정되지 않았습니다." }, { status: 500 });

  try {
    const body = await request.json();
    const { dreamText } = body;
    if (!dreamText) return NextResponse.json({ error: "꿈 내용을 입력해주세요." }, { status: 400 });

    const completion = await openai.chat.completions.create({
      model: FREE_MODEL, // 4o 는 2027-01-14 종료
      messages: [
        { role: "system", content: SYSTEM_PROMPT + RESPONSE_FORMAT },
        { role: "user", content: `사용자의 꿈 내용: "${dreamText}"\n이 꿈을 해몽해줘.` },
      ],
      response_format: { type: "json_object" },
      ...aiOptions(1500, "none", 0.7),
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return NextResponse.json({ error: "AI 응답이 없습니다." }, { status: 500 });

    const parsed = JSON.parse(content) as Record<string, unknown>;
    // gpt-6 회피 문장 걸러 내기(2026-12-08)
    for (const k of ["summary", "details", "actionGuide"]) {
      if (typeof parsed[k] === "string") parsed[k] = stripHedges(parsed[k], 8);
    }
    const title = `${String(dreamText).slice(0, 20)}... 꿈 해몽, 길몽일까 흉몽일까?`;

    // 🚀 [100% 무적 해결책] Supabase에 ID를 묻지 않고, Next.js 서버에서 직접 고유 ID(UUID)를 생성합니다!
    const dbId = crypto.randomUUID();

    const { error: insertError } = await supabase
      .from("dreams")
      .insert({
        id: dbId, // 💡 직접 생성한 ID를 강제로 꽂아넣습니다! 절대 undefined가 나올 수 없습니다.
        user_input: dreamText,
        title: title,
        summary: parsed.summary,
        details: parsed.details,
        action_guide: parsed.actionGuide,
        dream_type: parsed.type,
        score: parsed.score
      });

    if (insertError) {
      console.error("Dream DB insert error:", insertError);
      return NextResponse.json({ error: `DB 저장 실패: ${insertError.message}` }, { status: 500 });
    }

    // 우리가 만든 확실한 dbId를 프론트엔드로 넘겨줍니다.
    return NextResponse.json({ ...parsed, db_id: dbId });
  } catch (error: any) {
    console.error("Dream API Error:", error);
    return NextResponse.json({ error: `서버 에러 발생: ${error.message}` }, { status: 500 });
  }
}