import { cookies } from 'next/headers';

import { parseAuthInfo } from '@/lib/auth';
import type { MangaAdultView } from '@/lib/manga.types';
import { getMangaAdultView } from '@/lib/permissions';

import { MangaAdultViewProvider } from '@/components/manga/MangaSafeMode';

export default async function MangaAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 安全模式的按鈕與介紹／閱讀頁的標題要在伺服器渲染時就定好：等掛載後才讀，
  // 安全模式下網址裡的書名會先進 HTML。localstorage 模式沒有地方存安全模式，不給開關。
  const adultView: MangaAdultView =
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage'
      ? 'none'
      : await getMangaAdultView(
          parseAuthInfo(cookies().get('auth')?.value)?.username
        );
  return (
    <MangaAdultViewProvider value={adultView}>
      {children}
    </MangaAdultViewProvider>
  );
}
