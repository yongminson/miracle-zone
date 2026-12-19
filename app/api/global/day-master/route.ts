import { NextResponse } from "next/server";
import { dayMasterFromDate } from "@/lib/global/day-master";

// 글로벌(영어) 앱 전용 새 라우트 — 기존 API 는 건드리지 않는다. AI 없음, 비용 없음.
export async function POST(req: Request) {
  let birthDate = "";
  try {
    const body = await req.json();
    birthDate = typeof body?.birthDate === "string" ? body.birthDate : "";
  } catch {}
  const profile = dayMasterFromDate(birthDate);
  if (!profile) {
    return NextResponse.json({ error: "Please enter a valid birth date." }, { status: 400 });
  }
  return NextResponse.json({ profile });
}
