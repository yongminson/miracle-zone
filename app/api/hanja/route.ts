import { NextRequest, NextResponse } from "next/server";
import { tableData } from "@seyoungsong/hanjadict";
import HANJA_STROKES from "@/lib/name/hanja-strokes.json";

// 2026-12-08: 후보 순서를 '뜻 개수'로 정해서 이체자·확장 한자(㻄, 暜, 贒 …)가 대표 한자(普, 賢)보다 앞에 나왔다.
// 손님이 이체자를 고르면 획수·수리 등급이 전부 틀어진다. 그래서
//  1) 한국 표준 한자(KS X 1001, 4,888자 — 인명용 한자의 대표자 대부분)를 맨 앞에,
//  2) 표준 한자와 뜻·음이 똑같은 비표준 글자(이체자·간체자)는 빼고,
//  3) 유니코드 확장 영역 글자(㐀 이후 확장 A, 𠀀 같은 4바이트 글자)는 뺀다.
// KS X 1001 목록은 EUC-KR 한자 영역(0xCAA1–0xFDFE)을 풀어서 만든다(Node 기본 ICU).
const KS_HANJA: Set<string> = (() => {
  const set = new Set<string>();
  try {
    const dec = new TextDecoder("euc-kr");
    for (let a = 0xca; a <= 0xfd; a += 1) {
      for (let b = 0xa1; b <= 0xfe; b += 1) {
        const c = dec.decode(new Uint8Array([a, b]));
        if (c && c !== "�") set.add(c);
      }
    }
  } catch {
    // euc-kr 디코더가 없으면 빈 표 — 아래에서 예전처럼 점수로만 줄 세운다
  }
  return set;
})();
// 표준 한자 밖이지만 인명용으로 흔히 쓰는 글자
const NAME_EXTRA = new Set([..."昡昀昪曈婷"]);
const STROKES = HANJA_STROKES as unknown as Record<string, [number, number]>;
const isExtension = (c: string) => {
  const cp = c.codePointAt(0) ?? 0;
  return cp > 0xffff || (cp >= 0x3400 && cp <= 0x4dbf);
};

type HanjaEntry = { hanja: string; meaning: string; strokes?: number };

const TWO_SOUND_RULE: Record<string, string[]> = {
  용: ["룡"], 이: ["리"], 여: ["녀"], 유: ["류"], 연: ["련"],
  열: ["렬"], 예: ["례"], 율: ["률"], 낙: ["락"], 노: ["로"],
};

function getHanjaScore(hanja: string, originalMeaningFull: string, bestMeaning: string): number {
  let score = 0;


  const goodKeywords = ["아름다울", "빛날", "어질", "지혜", "뛰어날", "굳셀", "착할", "슬기", "길할", "덕", "현명할", "백성", "맑을", "밝을", "은혜", "옥돌", "보배"];
  for (const kw of goodKeywords) {
    if (bestMeaning.includes(kw)) {
      score += 300;
      break;
    }
  }

  const badKeywords = [
    "땅 이름", "산 이름", "강 이름", "물 이름", "나라 이름", "고을 이름", "별 이름", "벌레 이름", "짐승 이름", "새 이름",
    "벌레", "짐승", "새", "병", "죽을", "나쁠", "어리석을", "모양", "단위", "제사", "귀신", "악할", "흉할",
    "원망할", "근심할", "미워할", "어두울", "더러울", "속일", "벌줄", "죽일", "망할", "괴로울", "슬플", "가난할", "도둑"
  ];
  for (const bad of badKeywords) {
    if (originalMeaningFull.includes(bad)) {
      score -= 3000; 
      break;
    }
  }

  const coreNames = "美未微迷尾敏旻珉民閔秀洙守水壽修受首俊準遵駿浚智志地知芝枝賢玄炫顯英永榮泳映迎眞珍振辰進鎭瑞序舒書徐龍容用勇庸溶熔成星聖誠城姸延燕緣淵河夏荷東童同大大多正政廷停熙喜嬉載在才勳訓赫圭奎相尙基起機泰太源元原明命善宣恩銀敬景海光廣建宇佑祐碩錫哲喆浩鎬晧煥奐植亨鍾宗昇勝"
    // 12/8 추가: 흔한 성씨와 이름에 자주 쓰는 대표 한자(같은 음 안에서 맨 앞에 오게)
    + "金李朴崔鄭姜趙尹張林韓吳申權黃安宋柳洪全高文孫梁裵白許劉南沈盧丁車具郭禹朱任羅辛陳池嚴蔡千方楊孔康咸卞廉邊呂秋都魯石蘇愼馬薛吉周魏王"
    + "普輔保寶甫範昊晧皓允潤胤玧娟妍蓮鉉玹弦絃晛現賢顯旼珉敏昱旭煜郁炯亨衡馨惠慧蕙彗輝暉揮徽恩銀殷垠誾雅娥兒芽阿夏河荷賀霞雲運耘芸韻"
    + "仁寅認麟潾璘彬斌濱嬪頻聖誠晟盛承昇勝丞乘民玟旻岷貞廷婷禎政晶靜情柱住周宙珠株炷朱奎圭珪揆淑叔肅瑟膝湜植軾殖芯心沁深尋";
  if (coreNames.includes(hanja)) {
    score += 2000;
  }

  return score;
}

function getQueriesToMatch(query: string): string[] {
  return [query, ...(TWO_SOUND_RULE[query] || [])];
}

function searchByPronunciation(query: string): HanjaEntry[] {
  const queriesToMatch = getQueriesToMatch(query);
  const hanjaMap = new Map<string, { meaning: string, score: number }>(); 

  for (const [hanja, meaning] of Object.entries(tableData)) {
    if (!meaning || typeof meaning !== "string") continue;

    const readings = meaning.split(/[,;]/);
    let matchedMeaning = "";
    let readingIndex = 0;

    for (const [ri, reading] of readings.entries()) {
      readingIndex = ri;
      const clean = reading.replace(/\([^)]+\)/g, "").trim();
      for (const q of queriesToMatch) {
        if (clean.endsWith(q)) {
          matchedMeaning = clean; 
          break;
        }
      }
      if (matchedMeaning) break;
    }

    if (matchedMeaning) {
      if (matchedMeaning === query || matchedMeaning.length === 1) {
        matchedMeaning = `${query} (이름·지명)`;
      }
      
      // 첫째 음이 아닌 글자(允 의 연, 殷 의 안 …)는 뒤로 — 그 음의 대표 글자가 아니다
      const score = getHanjaScore(hanja, meaning, matchedMeaning) - (readingIndex > 0 ? 2500 : 0);

      if (!hanjaMap.has(hanja)) {
        hanjaMap.set(hanja, { meaning: matchedMeaning, score });
      } else {
         if(score > hanjaMap.get(hanja)!.score){
             hanjaMap.set(hanja, { meaning: matchedMeaning, score });
         }
      }
    }
  }

  const useTiers = KS_HANJA.size > 0;
  const isStandard = (c: string) => KS_HANJA.has(c) || NAME_EXTRA.has(c);
  const standardMeanings = new Set<string>();
  if (useTiers) {
    for (const [hanja, data] of hanjaMap.entries()) if (isStandard(hanja)) standardMeanings.add(data.meaning);
  }

  const results: (HanjaEntry & { score: number; tier: number; strokes: number })[] = [];
  for (const [hanja, data] of hanjaMap.entries()) {
    if (useTiers) {
      if (isExtension(hanja)) continue;
      // 표준 한자와 뜻·음이 같은 비표준 글자 = 이체자·간체자 → 뺀다(普 있으면 暜, 賢 있으면 贒·贤)
      if (!isStandard(hanja) && standardMeanings.has(data.meaning)) continue;
    }
    results.push({
      hanja,
      meaning: data.meaning,
      score: data.score,
      tier: !useTiers || isStandard(hanja) ? 0 : 1,
      strokes: STROKES[hanja]?.[0] ?? 0,
    });
  }

  results.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (b.score !== a.score) return b.score - a.score;
    // 점수가 같으면 획이 적은(흔히 쓰는) 글자부터
    if (a.strokes !== b.strokes) return (a.strokes || 99) - (b.strokes || 99);
    return a.meaning.localeCompare(b.meaning, "ko-KR");
  });

  // 응답 형식은 그대로(hanja·meaning) + strokes(원획) 하나 추가 — 토스 화면은 모르는 칸을 무시한다
  return results.map((r) => ({ hanja: r.hanja, meaning: r.meaning, ...(r.strokes ? { strokes: r.strokes } : {}) }));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { char } = body;
    if (!char || typeof char !== "string") return NextResponse.json({ error: "입력 오류" }, { status: 400 });

    const singleChar = char.trim().slice(0, 1);
    if (!singleChar) return NextResponse.json({ error: "입력 오류" }, { status: 400 });

    const results = searchByPronunciation(singleChar);
    return NextResponse.json({ results });
  } catch (error) {
    return NextResponse.json({ error: "서버 오류" }, { status: 500 });
  }
}