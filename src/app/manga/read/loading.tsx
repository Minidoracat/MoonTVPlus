/**
 * 開章節的即時回饋，和閱讀器自己的等待畫面同一個元件，頁面接手時不會跳。
 * 理由同 detail/loading.tsx：boundary 要放在被導覽到的這一段才會被預取。
 */
import { MangaReadWait } from './MangaReadStates';

export default function MangaReadLoading() {
  return (
    <div className='ui ui-mg-rd'>
      <MangaReadWait label='正在打開這一話' />
    </div>
  );
}
