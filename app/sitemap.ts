import { ZODIAC_2027 } from "@/lib/newyear/zodiac-2027";
import { bornYearList } from "@/lib/newyear/born-year-2027";
import { STEM_ORDER } from "@/app/global/day-master/content";
// app/sitemap.ts
import { MetadataRoute } from 'next';
import { supabase } from '@/app/lib/supabase';
import { isIndexablePost } from '@/lib/blog/daily-post';

// 🚀 베르첼의 고집불통 캐시를 강제로 부수고 항상 최신 지도를 만들게 하는 마법의 주문!
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://saju.ymstudio.co.kr';

  // 🗄️ 수파베이스에서 모든 블로그 글 가져오기
  const { data: posts } = await supabase
    .from('blog_posts')
    .select('slug, created_at, content')
    .order('created_at', { ascending: false });

  // 가져온 글들을 지도 형식에 맞게 변환
  const blogUrls = posts?.filter((post) => isIndexablePost(post)).map((post) => ({
    url: `${baseUrl}/blog/${post.slug}`,
    lastModified: new Date(post.created_at),
  })) || [];

  return [
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 1,
    },
    {
      url: `${baseUrl}/tools`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/newyear`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/kakao-mind`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/season`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    // 기능별 입구 페이지 (lib/seo/feature-pages.ts). /lotto 는 아래에 따로 있다
    ...["/fortune", "/zodiac", "/gunghap", "/haemong", "/gwansang", "/ireum", "/songeum", "/mbti-test"].map((path) => ({
      url: `${baseUrl}${path}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    {
      url: `${baseUrl}/manse`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/sonday`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/together`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/taekil`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/monthly`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    },
    ...ZODIAC_2027.map((z) => ({
      url: `${baseUrl}/newyear/${z.slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    // 년생별 2027 신년운세 (/newyear/born/1945 ~ 2015)
    ...bornYearList().map((y) => ({
      url: `${baseUrl}/newyear/born/${y}`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    {
      url: `${baseUrl}/lock`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/vip`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/lotto`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    },
    // 영어 안내(일간 10종) — 글로벌 Seol 앱 입구. /global 이야기 화면 자체는 noindex
    ...["", ...STEM_ORDER.map((k) => `/${k}`)].map((p) => ({
      url: `${baseUrl}/global/day-master${p}`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...blogUrls,
  ];
}