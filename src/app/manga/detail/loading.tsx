/**
 * 介紹頁骨架：路由切換（loading boundary）與頁面抓資料時共用同一個，兩段之間不會換一種骨架而閃一下。
 * 放在 detail 這層才有效：Next 14 的預取只會停在「被導覽到的那一段」裡的 boundary，
 * 上層 app/manga/loading.tsx 對 /manga → /manga/detail 不起作用（實測網址照樣等完整回應才切換）。
 */
import MangaDetailFrame, {
  MangaDetailSkeleton,
} from '@/components/manga/MangaDetailFrame';

export default function MangaDetailLoading() {
  return (
    <MangaDetailFrame>
      <MangaDetailSkeleton />
    </MangaDetailFrame>
  );
}
