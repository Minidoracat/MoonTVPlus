import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';

/** 還在找的時候：先說在做什麼，下面用灰條佔位 */
export const Finding = ({ children }: { children: ReactNode }) => (
  <div role='status'>
    <p className='ui-fa-end'>
      <LoaderCircle className='ui-ic' aria-hidden />
      {children}
    </p>
    <div className='ui-fa-ln' aria-hidden>
      <i className='ui-sk' />
      <i className='ui-sk' />
      <i className='ui-sk' />
    </div>
  </div>
);
