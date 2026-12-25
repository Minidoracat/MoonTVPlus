import type { TVList } from '@/components/tv/data';
import TVBrowsePage from '@/components/tv/TVBrowsePage';

const LISTS: TVList[] = [
  { title: '熱門綜藝', kind: 'tv', find: { category: 'show', type: 'show' } },
  {
    title: '大陸綜藝',
    kind: 'tv',
    find: { category: 'show', type: 'show_domestic' },
  },
  { title: '韓國綜藝', kind: 'tv', find: { format: '综艺', region: '韩国' } },
  { title: '脫口秀', kind: 'tv', find: { format: '综艺', label: '脱口秀' } },
];

export default function TVVarietyPage() {
  return <TVBrowsePage lists={LISTS} />;
}
