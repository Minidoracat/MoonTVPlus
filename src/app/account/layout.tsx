import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import '@/styles/ui/sys.css';

import { parseAuthInfo } from '@/lib/auth';

import { MeProvider } from '@/components/account/AccountFrame';

export default function AccountLayout({ children }: { children: ReactNode }) {
  const auth = parseAuthInfo(cookies().get('auth')?.value);
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  return (
    <MeProvider
      me={{
        name: auth?.username || '我',
        role: auth?.role ?? 'user',
        accounts: storageType !== 'localstorage',
        tvbox: process.env.ENABLE_TVBOX_SUBSCRIBE === 'true',
      }}
    >
      {children}
    </MeProvider>
  );
}
