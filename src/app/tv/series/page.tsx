import type { TVList } from '@/components/tv/data';
import TVBrowsePage from '@/components/tv/TVBrowsePage';

const LISTS: TVList[] = [
  { title: '熱播劇集', kind: 'tv', find: { category: 'tv', type: 'tv' } },
  {
    title: '大陸劇',
    kind: 'tv',
    find: { category: 'tv', type: 'tv_domestic' },
  },
  { title: '美劇', kind: 'tv', find: { category: 'tv', type: 'tv_american' } },
  { title: '韓劇', kind: 'tv', find: { category: 'tv', type: 'tv_korean' } },
];

export default function TVSeriesPage() {
  return <TVBrowsePage lists={LISTS} />;
}
