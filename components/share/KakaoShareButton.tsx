"use client";

import { useEffect, useState } from "react";
import { logEvent, withShareUtm } from "@/lib/analytics";

/**
 * 카카오톡 공유 버튼 (2026-11-30).
 * 11월 공유 기록이 사실상 0건이었다 — 사주·운세는 친구·가족에게 보내는 콘텐츠인데 한국에서 가장 많이 쓰는 카톡 공유가 없었다.
 *
 * - NEXT_PUBLIC_KAKAO_JS_KEY(카카오 개발자 JavaScript 키 — 원래 화면에 공개되는 키)가 있으면 카톡 공유 창을 연다.
 *   카카오 개발자 콘솔 > 플랫폼 > Web 에 saju.ymstudio.co.kr 이 등록돼 있어야 동작한다.
 * - 키가 없거나 SDK 를 못 불러오면 휴대폰 공유 창(navigator.share), 그것도 없으면(PC) 링크 복사로 대신한다.
 * - 토스 빌드에서는 숨긴다. 앱(WebView)에서는 보인다 — 앱이 intent:// 를 카카오톡으로 넘겨 준다.
 *   휴대폰에서 2.5초 안에 카톡이 안 열리면 링크를 복사해 둔다.
 * - 링크에는 utm_source=share&utm_medium={feature} 를 붙여 공유로 온 손님을 따로 센다.
 */

const SDK_URL = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";
const SITE = "https://saju.ymstudio.co.kr";

type KakaoSdk = {
  isInitialized(): boolean;
  init(key: string): void;
  Share: { sendDefault(settings: Record<string, unknown>): void };
};

let sdkPromise: Promise<KakaoSdk | null> | null = null;

function loadKakao(): Promise<KakaoSdk | null> {
  const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
  if (!key) return Promise.resolve(null);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve) => {
    const ready = () => {
      const k = (window as unknown as { Kakao?: KakaoSdk }).Kakao;
      if (!k) return resolve(null);
      try {
        if (!k.isInitialized()) k.init(key);
        resolve(k);
      } catch {
        resolve(null);
      }
    };
    if ((window as unknown as { Kakao?: KakaoSdk }).Kakao) return ready();
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = ready;
    s.onerror = () => {
      sdkPromise = null;
      resolve(null);
    };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

/** 링크 복사. 앱 WebView 처럼 clipboard API 가 막힌 곳은 옛 방식(execCommand)으로 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

type Props = {
  /** 무엇을 공유했는지 — 이벤트와 utm_medium 에 쓴다(newyear·born·zodiac …) */
  feature: string;
  /** 공유받은 사람이 열 주소(사이트 안 경로, 예: "/newyear") */
  path: string;
  title: string;
  description: string;
  /** 카톡 말풍선 버튼 문구 */
  buttonTitle?: string;
  /** 사이트 안 이미지 경로(예: "/images/zodiac-horse.png"). 없으면 대표 이미지 */
  imagePath?: string;
  label?: string;
  className?: string;
};

export function KakaoShareButton({
  feature,
  path,
  title,
  description,
  buttonTitle = "내 운세도 보기",
  imagePath = "/og-image.png",
  label = "카카오톡으로 친구에게 보내기",
  className,
}: Props) {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // 앱(WebView)에서도 보인다(11/30 오너 확인): 카톡 SDK 가 여는 intent:// 주소를 앱이 카카오톡으로 넘겨 준다
    // (명운-rn openExternalApp — 10/13 카카오 간편로그인 때 만든 길). 토스 빌드만 숨긴다.
    setVisible(process.env.NEXT_PUBLIC_PLATFORM !== "toss");
    // 누르기 전에 미리 불러 둔다(누른 순간 바로 열리게)
    void loadKakao();
  }, []);

  if (!visible) return null;

  const showCopied = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const share = async () => {
    const url = withShareUtm(`${SITE}${path}`, feature);
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const kakao = await loadKakao();
    if (kakao) {
      try {
        kakao.Share.sendDefault({
          objectType: "feed",
          content: {
            title,
            description,
            imageUrl: `${SITE}${imagePath}`,
            link: { mobileWebUrl: url, webUrl: url },
          },
          buttons: [{ title: buttonTitle, link: { mobileWebUrl: url, webUrl: url } }],
        });
        void logEvent("share_click", { feature, via: "kakao" });
        // 휴대폰에서 카톡이 열리면 이 화면이 뒤로 숨는다. 2.5초가 지나도 그대로면(앱 안·일부 브라우저에서 막힘)
        // 링크를 복사해 둔다 — 손님이 카톡에 붙여넣기만 하면 되게.
        if (isMobile) {
          let left = false;
          const onHide = () => {
            if (document.visibilityState === "hidden") left = true;
          };
          document.addEventListener("visibilitychange", onHide);
          setTimeout(() => {
            document.removeEventListener("visibilitychange", onHide);
            if (!left && document.visibilityState === "visible") {
              void copyText(url).then((ok) => {
                if (ok) {
                  void logEvent("share_click", { feature, via: "kakao_fallback_copy" });
                  showCopied();
                }
              });
            }
          }, 2500);
        }
        return;
      } catch {
        // 아래 대체 방법으로
      }
    }
    try {
      if (navigator.share) {
        void logEvent("share_click", { feature, via: "native" });
        await navigator.share({ title, text: description, url });
        return;
      }
      if (await copyText(url)) {
        void logEvent("share_click", { feature, via: "copy" });
        showCopied();
      }
    } catch {
      // 공유 취소 — 알리지 않는다
    }
  };

  return (
    <button
      type="button"
      onClick={() => void share()}
      className={
        className ??
        "flex w-full items-center justify-center gap-2 rounded-2xl bg-[#FEE500] py-3 text-sm font-bold text-[#191919] transition hover:brightness-95"
      }
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
        <path d="M12 3C6.48 3 2 6.58 2 11c0 2.83 1.84 5.32 4.62 6.74l-.96 3.52c-.08.3.26.54.52.37l4.2-2.78c.53.06 1.07.1 1.62.1 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
      </svg>
      {copied ? "링크를 복사했어요 · 카톡에 붙여넣어 주세요" : label}
    </button>
  );
}
