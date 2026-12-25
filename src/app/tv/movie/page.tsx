import type { TVList } from '@/components/tv/data';
import TVBrowsePage from '@/components/tv/TVBrowsePage';

const LISTS: TVList[] = [
  {
    title: '熱門電影',
    kind: 'movie',
    find: { category: '热门', type: '全部' },
  },
  {
    title: '高分電影',
    kind: 'movie',
    find: { category: '豆瓣高分', type: '全部' },
  },
  { title: '動作電影', kind: 'movie', find: { category: '动作' } },
  { title: '科幻電影', kind: 'movie', find: { category: '科幻' } },
];

export default function TVMoviePage() {
  return <TVBrowsePage lists={LISTS} />;
}
