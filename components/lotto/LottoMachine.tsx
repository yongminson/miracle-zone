"use client";

import { useEffect, useRef, useState } from "react";

// 🎱 로또 추첨기 — 투명한 통 안에서 공 45개가 돌다가 정해진 번호가 하나씩 관을 타고 받침대로 굴러 나온다.
// 번호는 부모(서버 계산·무작위)가 이미 정한 것이고, 여기서는 꺼내는 순서만 섞어 보여 준다.

const W = 320;
const H = 340;
const CX = 160;
const CY = 136;
const R = 106; // 통 안쪽 반지름
const BALL = 10; // 통 속 공
const TRAY_BALL = 14; // 받침대 공(앞쪽이라 더 크게)
const FIRST_AT = 1.8; // 첫 공이 나오기 시작하는 시각(초)
const EVERY = 1.25; // 공 사이 간격(초)
const ROLL = 1.35; // 공 하나가 굴러 나오는 시간(초)
const STEP = 1 / 120;

type Point = { x: number; y: number };
type Ball = Point & { n: number; vx: number; vy: number; rot: number; out: boolean };
type Rolling = { n: number; at: number; path: Point[]; length: number; landed: boolean };

const EXIT: Point = { x: CX + R * Math.cos(0.62), y: CY + R * Math.sin(0.62) };
const TRAY_IN: Point = { x: 262, y: 262 };
const CHUTE: [Point, Point] = [{ x: 306, y: 226 }, { x: 304, y: 256 }];
const slot = (i: number): Point => ({ x: 82 + i * 30, y: 298 - i * 6 });

const COLORS: [number, string, string, string][] = [
  [10, "#fde047", "#eab308", "#1c1917"],
  [20, "#60a5fa", "#2563eb", "#ffffff"],
  [30, "#f87171", "#dc2626", "#ffffff"],
  [40, "#9ca3af", "#4b5563", "#ffffff"],
  [45, "#4ade80", "#16a34a", "#ffffff"],
];

function chutePoint(t: number): Point {
  const u = 1 - t;
  const at = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return { x: at(EXIT.x, CHUTE[0].x, CHUTE[1].x, TRAY_IN.x), y: at(EXIT.y, CHUTE[0].y, CHUTE[1].y, TRAY_IN.y) };
}

function layer(w: number, h: number, scale: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  paint(g);
  return c;
}

function paintBall(g: CanvasRenderingContext2D, n: number) {
  const [, light, dark, text] = COLORS.find(([max]) => n <= max)!;
  g.translate(TRAY_BALL, TRAY_BALL);
  g.fillStyle = dark;
  g.beginPath();
  g.arc(0, 0, TRAY_BALL - 0.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = light;
  g.globalAlpha = 0.5;
  g.beginPath();
  g.arc(0, 0, TRAY_BALL - 3.2, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = text;
  g.font = "bold 14px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 0, 1);
}

// 빛은 늘 왼쪽 위에서 오므로 공이 굴러도 음영은 돌리지 않는다
function paintShade(g: CanvasRenderingContext2D) {
  const s = g.createRadialGradient(TRAY_BALL * 0.65, TRAY_BALL * 0.55, 1, TRAY_BALL, TRAY_BALL, TRAY_BALL);
  s.addColorStop(0, "rgba(255,255,255,0.75)");
  s.addColorStop(0.35, "rgba(255,255,255,0.08)");
  s.addColorStop(0.7, "rgba(0,0,0,0)");
  s.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = s;
  g.beginPath();
  g.arc(TRAY_BALL, TRAY_BALL, TRAY_BALL - 0.5, 0, Math.PI * 2);
  g.fill();
}

function paintBack(g: CanvasRenderingContext2D) {
  // 파란 받침
  g.fillStyle = "#0b1a4a";
  g.beginPath();
  g.ellipse(CX, 312, 136, 24, 0, 0, Math.PI * 2);
  g.fill();
  const top = g.createLinearGradient(0, 278, 0, 326);
  top.addColorStop(0, "#1e3a9e");
  top.addColorStop(1, "#3b5bdb");
  g.fillStyle = top;
  g.beginPath();
  g.ellipse(CX, 304, 134, 22, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(147,197,253,0.6)";
  g.lineWidth = 1.2;
  g.stroke();
  // 투명 기둥
  for (const x of [104, 128, 176, 200]) {
    const c = g.createLinearGradient(x, 0, x + 16, 0);
    c.addColorStop(0, "rgba(226,232,240,0.45)");
    c.addColorStop(0.4, "rgba(148,163,184,0.12)");
    c.addColorStop(1, "rgba(226,232,240,0.32)");
    g.fillStyle = c;
    g.fillRect(x, 200, 16, 104);
  }
  // 바깥 고리
  g.strokeStyle = "rgba(226,232,240,0.28)";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(CX, CY, R + 20, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.5)";
  g.lineWidth = 1;
  g.beginPath();
  g.arc(CX, CY, R + 22.5, 0, Math.PI * 2);
  g.stroke();
  // 고리와 통을 잇는 고정쇠
  g.strokeStyle = "#94a3b8";
  g.lineWidth = 4;
  for (const a of [-2.4, -0.75, 2.4]) {
    g.beginPath();
    g.moveTo(CX + (R + 3) * Math.cos(a), CY + (R + 3) * Math.sin(a));
    g.lineTo(CX + (R + 22) * Math.cos(a), CY + (R + 22) * Math.sin(a));
    g.stroke();
  }
  // 꼭대기 장치
  const cap = g.createLinearGradient(142, 0, 178, 0);
  cap.addColorStop(0, "#64748b");
  cap.addColorStop(0.4, "#e2e8f0");
  cap.addColorStop(1, "#475569");
  g.fillStyle = cap;
  g.fillRect(146, 4, 28, 26);
  g.fillRect(138, 26, 44, 6);
  // 통 안쪽
  const inside = g.createRadialGradient(CX - 30, CY - 40, 10, CX, CY, R);
  inside.addColorStop(0, "rgba(255,255,255,0.16)");
  inside.addColorStop(1, "rgba(100,130,190,0.20)");
  g.fillStyle = inside;
  g.beginPath();
  g.arc(CX, CY, R + 2, 0, Math.PI * 2);
  g.fill();
  // 공이 굴러 나오는 관과 받침대
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 32;
  g.strokeStyle = "rgba(203,213,225,0.20)";
  g.beginPath();
  g.moveTo(EXIT.x, EXIT.y);
  g.bezierCurveTo(CHUTE[0].x, CHUTE[0].y, CHUTE[1].x, CHUTE[1].y, TRAY_IN.x, TRAY_IN.y);
  g.lineTo(slot(0).x, slot(0).y);
  g.stroke();
}

function paintFront(g: CanvasRenderingContext2D) {
  // 유리 테두리와 반사광
  g.strokeStyle = "rgba(255,255,255,0.65)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(CX, CY, R + 2, 0, Math.PI * 2);
  g.stroke();
  g.lineCap = "round";
  g.strokeStyle = "rgba(255,255,255,0.38)";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(CX, CY, R - 9, Math.PI * 1.08, Math.PI * 1.38);
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.lineWidth = 4;
  g.beginPath();
  g.arc(CX, CY, R - 8, Math.PI * 0.1, Math.PI * 0.28);
  g.stroke();
  // 받침대 앞 유리 선
  const a = slot(0);
  g.strokeStyle = "rgba(255,255,255,0.6)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(a.x - 12, a.y + 18.5);
  g.lineTo(TRAY_IN.x + 6, TRAY_IN.y + 16);
  g.moveTo(a.x - 12, a.y - 13);
  g.lineTo(TRAY_IN.x - 4, TRAY_IN.y - 17);
  g.stroke();
}

function step(balls: Ball[], blowing: boolean, time: number) {
  for (const b of balls) {
    if (b.out) continue;
    b.vy += 620 * STEP;
    if (blowing) {
      const dx = b.x - CX;
      const dy = b.y - CY;
      const r = Math.hypot(dx, dy) || 1;
      // 바람: 통을 따라 도는 흐름 + 공마다 다른 흔들림. 바깥 공은 안으로 밀어 가운데가 비지 않게 한다
      const spin = (300 + 80 * Math.sin(time * 1.7)) * Math.min(1, r / 45);
      const wobble = time * 4 + b.n * 2.4;
      const inward = 520 * Math.max(0, Math.sin(time * 2.6 + b.n * 1.9)) * (r / R);
      const tx = (-dy / r) * spin - (dx / r) * inward + 170 * Math.cos(wobble);
      const ty = (dx / r) * spin - (dy / r) * inward + 170 * Math.sin(wobble * 1.3) - 60;
      b.vx += (tx - b.vx) * 7 * STEP;
      b.vy += (ty - b.vy) * 7 * STEP - 620 * STEP * 0.85;
    } else {
      b.vx *= 0.996;
    }
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    b.rot += (b.vx * STEP) / BALL;
  }
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.out) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.out) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * BALL * BALL || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const push = (2 * BALL - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const hit = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (hit > 0) {
        const k = hit * (blowing ? 0.9 : 0.6);
        a.vx -= k * nx;
        a.vy -= k * ny;
        b.vx += k * nx;
        b.vy += k * ny;
      }
    }
  }
  for (const b of balls) {
    if (b.out) continue;
    const dx = b.x - CX;
    const dy = b.y - CY;
    const r = Math.hypot(dx, dy);
    if (r <= R - BALL) continue;
    const nx = dx / r;
    const ny = dy / r;
    b.x = CX + nx * (R - BALL);
    b.y = CY + ny * (R - BALL);
    const hit = b.vx * nx + b.vy * ny;
    if (hit > 0) {
      b.vx -= hit * nx * (blowing ? 1.6 : 1.2);
      b.vy -= hit * ny * (blowing ? 1.6 : 1.2);
    }
  }
}

function pathFor(from: Point, index: number): { path: Point[]; length: number } {
  const path: Point[] = [{ x: from.x, y: from.y }];
  for (let i = 0; i <= 24; i++) path.push(chutePoint(i / 24));
  path.push(slot(index));
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return { path, length };
}

function pointAt(path: Point[], dist: number): Point {
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (dist <= seg) {
      const k = seg ? dist / seg : 0;
      return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * k, y: path[i - 1].y + (path[i].y - path[i - 1].y) * k };
    }
    dist -= seg;
  }
  return path[path.length - 1];
}

/** numbers 가 새 배열로 바뀔 때마다 추첨을 처음부터 한 번 보여 준다. null 이면 공이 가라앉은 대기 모습. */
export function LottoMachine({ numbers, onBall, onDone }: {
  numbers: number[] | null;
  onBall?: (n: number) => void;
  onDone?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const callbacks = useRef({ onBall, onDone });
  const skipRef = useRef(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    callbacks.current = { onBall, onDone };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) {
      // 그림을 못 그리는 기기에서도 번호는 나와야 한다
      numbers?.forEach((n) => callbacks.current.onBall?.(n));
      if (numbers) callbacks.current.onDone?.();
      return;
    }
    const scale = Math.min(window.devicePixelRatio || 1, 2) * 1.15;
    canvas.width = W * scale;
    canvas.height = H * scale;
    g.scale(scale, scale);

    const size = TRAY_BALL * 2;
    const sprites = Array.from({ length: 45 }, (_, i) => layer(size, size, scale, (c) => paintBall(c, i + 1)));
    const shade = layer(size, size, scale, paintShade);
    const back = layer(W, H, scale, paintBack);
    const front = layer(W, H, scale, paintFront);

    const balls: Ball[] = Array.from({ length: 45 }, (_, i) => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * (R - BALL * 2);
      return { n: i + 1, x: CX + r * Math.cos(a), y: CY + r * Math.sin(a), vx: 0, vy: 0, rot: a, out: false };
    });
    for (let i = 0; i < 260; i++) step(balls, false, 0); // 시작 전에 공을 바닥에 가라앉혀 둔다

    const order = numbers ? [...numbers].sort(() => Math.random() - 0.5) : [];
    const rolling: Rolling[] = [];

    const drawBall = (n: number, x: number, y: number, radius: number, rot: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.drawImage(sprites[n - 1], -radius, -radius, radius * 2, radius * 2);
      g.restore();
      g.drawImage(shade, x - radius, y - radius, radius * 2, radius * 2);
    };

    const paint = (time: number) => {
      g.clearRect(0, 0, W, H);
      g.drawImage(back, 0, 0, W, H);
      for (const b of balls) if (!b.out) drawBall(b.n, b.x, b.y, BALL, b.rot);
      for (const r of rolling) {
        const t = Math.min(1, (time - r.at) / ROLL);
        const dist = r.length * t * t * (2.2 - 1.2 * t);
        const p = pointAt(r.path, dist);
        const radius = BALL + (TRAY_BALL - BALL) * Math.min(1, dist / (r.length * 0.55));
        drawBall(r.n, p.x, p.y, radius, (r.length - dist) / TRAY_BALL); // 받침대에 서면 숫자가 바로 선다
      }
      g.drawImage(front, 0, 0, W, H);
    };

    if (!numbers) {
      paint(0);
      return;
    }

    const release = (at: number) => {
      const b = balls[order[rolling.length] - 1];
      b.out = true;
      rolling.push({ n: b.n, at, ...pathFor(b, rolling.length), landed: false });
    };

    skipRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = 0;
    let time = 0;
    let lag = 0;
    let doneAt = 0;
    const loop = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      if (!last) setRunning(true);
      last = now;
      time += dt;
      if (rolling.length < order.length && time >= FIRST_AT + rolling.length * EVERY) release(time);
      if (skipRef.current && !doneAt) {
        while (rolling.length < order.length) release(time);
        for (const r of rolling) r.at = Math.min(r.at, time - ROLL);
      }
      for (lag += dt; lag >= STEP; lag -= STEP) step(balls, !doneAt, time);
      for (const r of rolling) {
        if (r.landed || time - r.at < ROLL) continue;
        r.landed = true;
        callbacks.current.onBall?.(r.n);
      }
      paint(time);
      if (!doneAt && rolling.length === order.length && rolling.every((r) => r.landed)) {
        doneAt = time || STEP;
        setRunning(false);
        callbacks.current.onDone?.();
      }
      // 끝나면 공이 가라앉을 때까지만 그리고 멈춘다(배터리)
      if (!doneAt || time - doneAt < 2.5) frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [numbers]);

  return (
    <div className="mx-auto w-full max-w-[340px]">
      <canvas ref={canvasRef} role="img" aria-label="로또 추첨기" className="block w-full" style={{ aspectRatio: `${W} / ${H}` }} />
      <div className="flex h-9 items-center justify-center">
        {running && (
          <button type="button" onClick={() => { skipRef.current = true; }} className="px-4 py-2 text-xs text-yellow-50/60 underline underline-offset-4">
            바로 결과 보기
          </button>
        )}
      </div>
    </div>
  );
}
