import { notFound } from 'next/navigation';
import { ReactNode } from 'react';

import '@/styles/ui/tv.css';

import { isTVModeEnabled } from '@/lib/tv-mode';

import TVRemoteReceiver from '@/components/tv/TVRemoteReceiver';
import TVVirtualRemote from '@/components/tv/TVVirtualRemote';

import { PALETTES } from '@/styles/palettes';

export const metadata = {
  title: 'TV - MoonTV Plus',
};

/** 電視版固定深色：不管這台平常用淺色還深色，配色都用深的那一組 */
const darkCss = PALETTES.map(
  ({ id, dark }) =>
    `:root[data-t=${id}]:has(.ui-tv-app){color-scheme:dark;${Object.entries(
      dark
    )
      .map(([key, value]) => `--${key}:${value}`)
      .join(';')}}`
).join('');

export default function Layout({ children }: { children: ReactNode }) {
  if (!isTVModeEnabled()) {
    notFound();
  }

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: darkCss }} />
      {children}
      <TVVirtualRemote />
      <TVRemoteReceiver />
    </>
  );
}
