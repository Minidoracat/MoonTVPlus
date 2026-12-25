import { redirect } from 'next/navigation';

import SettingsPage from '@/components/settings/SettingsPage';

const PAGES = [
  'look',
  'play',
  'lang',
  'danmaku',
  'home',
  'down',
  'mail',
  'source',
  'backup',
];

export default function Page({ params }: { params: { page: string } }) {
  if (!PAGES.includes(params.page)) redirect('/settings');
  return <SettingsPage page={params.page} />;
}
