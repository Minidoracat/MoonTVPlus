/**
 * 從站內其他區塊（首頁、更多）進入 /manga 時的即時回饋。沒有 boundary 時，點下去畫面會停在
 * 上一頁、只剩頂端一條細進度條，直到伺服器回應，看起來像點了沒反應。
 * 只管進入 manga 這一段；detail、read 各有自己的 loading.tsx（原因見 detail/loading.tsx）。
 */
import MangaFrame from '@/components/manga/MangaFrame';
import { Skel } from '@/components/ui';

export default function MangaLoading() {
  return (
    <MangaFrame>
      <Skel count={12} />
    </MangaFrame>
  );
}
