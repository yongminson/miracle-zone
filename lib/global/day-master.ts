import { Solar } from "lunar-javascript";

/**
 * 글로벌(영어) 앱 — 일간(Day Master) 카드. AI 없이 계산 + 고정 문장.
 * 해외 손님은 양력만 받는다. 태어난 시간은 쓰지 않는다(다른 기능과 같게 정오 기준).
 */

export type StemKey = "gap" | "eul" | "byeong" | "jeong" | "mu" | "gi" | "gyeong" | "sin" | "im" | "gye";
export type ElementKey = "wood" | "fire" | "earth" | "metal" | "water";

export type DayMasterProfile = {
  key: StemKey;
  hanja: string;
  /** "Gap Wood" 처럼 카드 맨 위에 쓰는 이름 */
  name: string;
  element: ElementKey;
  yang: boolean;
  /** 상징 한 줄 — "The Pine Tree" */
  symbol: string;
  /** 무당 캐릭터가 결과를 처음 말할 때 한 줄 */
  reveal: string;
  you: string;
  love: string;
  shadow: string;
};

const HANJA_TO_KEY: Record<string, StemKey> = {
  甲: "gap", 乙: "eul", 丙: "byeong", 丁: "jeong", 戊: "mu", 己: "gi", 庚: "gyeong", 辛: "sin", 壬: "im", 癸: "gye",
};

export const DAY_MASTERS: Record<StemKey, DayMasterProfile> = {
  gap: {
    key: "gap", hanja: "甲", name: "Gap Wood", element: "wood", yang: true,
    symbol: "The Pine Tree",
    reveal: "A pine tree walked into my shrine. Tall, stubborn, and still growing.",
    you: "You grow straight up, whatever the weather. People lean on you because you don't bend easily, and you'd rather lead than wait for permission.",
    love: "You love like you build: slowly, for the long run. You need a partner you can respect, not one you have to carry.",
    shadow: "A tree that never bends can snap. Saying 'I was wrong' is not the same as falling.",
  },
  eul: {
    key: "eul", hanja: "乙", name: "Eul Wood", element: "wood", yang: false,
    symbol: "The Climbing Vine",
    reveal: "A vine. Soft on the outside, impossible to pull out once you take root.",
    you: "You find a way through any crack. You read rooms fast, adapt faster, and quietly end up exactly where you wanted to be.",
    love: "You bloom when someone gives you something steady to hold on to. Affection, given daily, matters more to you than grand gestures.",
    shadow: "Wrapping yourself around the wrong person feels like love. It isn't. Check what you're climbing.",
  },
  byeong: {
    key: "byeong", hanja: "丙", name: "Byeong Fire", element: "fire", yang: true,
    symbol: "The Sun",
    reveal: "The whole room got brighter when you came in. Of course. You're the sun.",
    you: "You shine on everyone without choosing. Generous, loud in the best way, and honest to a fault. People feel warmer just standing near you.",
    love: "You fall fast and you fall openly. You want someone who can enjoy your light without trying to dim it.",
    shadow: "The sun burns out the people closest to it. Rest is not weakness, and not everyone wants noon all day.",
  },
  jeong: {
    key: "jeong", hanja: "丁", name: "Jeong Fire", element: "fire", yang: false,
    symbol: "The Candle Flame",
    reveal: "I lit a candle for you an hour ago. Now I see why. You are one.",
    you: "Your warmth is focused, not loud. You notice what others miss, remember small things, and light up one person at a time.",
    love: "You love deeply and privately. One real person matters more to you than a crowd of admirers.",
    shadow: "A candle flickers in every draft. Don't let one cold word decide how bright you're allowed to be.",
  },
  mu: {
    key: "mu", hanja: "戊", name: "Mu Earth", element: "earth", yang: true,
    symbol: "The Mountain",
    reveal: "A mountain. Calm, huge, and very hard to move. I like you already.",
    you: "You are the steady one. When everything shakes, people come to you. You keep secrets, keep promises, and keep your head.",
    love: "You don't chase. You stay. Your love is shelter, and the right person will notice how safe they feel with you.",
    shadow: "Mountains don't talk about their feelings. Say it out loud before someone mistakes your silence for distance.",
  },
  gi: {
    key: "gi", hanja: "己", name: "Gi Earth", element: "earth", yang: false,
    symbol: "The Garden Soil",
    reveal: "Garden soil. Everything planted near you grows. Have you noticed?",
    you: "You take care of people, quietly and practically. You remember who needs what, and you make places feel like home.",
    love: "You love by tending: meals, check-ins, small fixes. You need someone who tends to you back, not just takes the harvest.",
    shadow: "Soil can be drained dry. Caring for everyone first is how you end up with nothing left for yourself.",
  },
  gyeong: {
    key: "gyeong", hanja: "庚", name: "Gyeong Metal", element: "metal", yang: true,
    symbol: "The Iron Blade",
    reveal: "Iron. You cut straight to the point. Good. So do I.",
    you: "You are decisive, loyal, and allergic to nonsense. You say what you mean, and you protect your people without being asked.",
    love: "You love with your whole sense of loyalty. Once you choose someone, you would fight the world for them.",
    shadow: "A blade that cuts everything cuts the hand that holds it too. Soften the edge with the ones you love.",
  },
  sin: {
    key: "sin", hanja: "辛", name: "Sin Metal", element: "metal", yang: false,
    symbol: "The Jewel",
    reveal: "A jewel. Polished, sharp-eyed, and secretly very sensitive.",
    you: "You have taste and standards, and you notice every flaw, starting with your own. You shine brightest when someone sees your worth.",
    love: "You want to be chosen, clearly and on purpose. Half-hearted attention feels like an insult to you.",
    shadow: "Jewels are cut by pressure. You don't need to be flawless to be loved.",
  },
  im: {
    key: "im", hanja: "壬", name: "Im Water", element: "water", yang: true,
    symbol: "The Ocean",
    reveal: "The ocean. Deep, restless, and much bigger than you let people see.",
    you: "Your mind never stops moving. You are curious, free, and wise beyond your plans. Rules feel like walls to you.",
    love: "You need space to breathe inside a relationship. The right person is a harbor, not a cage.",
    shadow: "An ocean without a shore floods everything. Choose a direction and let the waves carry you there.",
  },
  gye: {
    key: "gye", hanja: "癸", name: "Gye Water", element: "water", yang: false,
    symbol: "The Rain",
    reveal: "Rain. Gentle, quiet, and it gets into everything. Even me.",
    you: "You feel what others feel before they say it. Intuitive, imaginative, and quietly wise, you change people slowly, like rain changes stone.",
    love: "You love with your whole intuition. You know when something is wrong long before anyone tells you.",
    shadow: "You soak up other people's moods. Not every storm you feel is yours to carry.",
  },
};

/** "YYYY-MM-DD"(양력) → 일간. 잘못된 날짜면 null */
export function dayMasterFromDate(birthDate: string): DayMasterProfile | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || y > 2100 || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  const stem = Solar.fromYmdHms(y, mo, d, 12, 0, 0).getLunar().getEightChar().getDayGan();
  const key = HANJA_TO_KEY[stem];
  return key ? DAY_MASTERS[key] : null;
}
