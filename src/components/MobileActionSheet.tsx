import type { ReactNode } from 'react';

import '@/styles/ui/film.css';

import { Li, List, Pic, Sheet } from '@/components/ui';

export interface ActionItem {
  id: string;
  label: string;
  icon: ReactNode;
  onClick: () => void | Promise<void>;
  color?: 'default' | 'danger' | 'primary';
  disabled?: boolean;
}

/** 長按或按右鍵出來的選單，漫畫和電子書的卡片還在用 */
export default function MobileActionSheet({
  isOpen,
  onClose,
  title,
  sourceName,
  poster,
  actions,
  onPosterClick,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  sourceName?: string;
  poster?: string;
  actions: ActionItem[];
  onPosterClick?: () => void;
}) {
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <Sheet open={isOpen} onClose={onClose} title={title} sub={sourceName}>
      <List>
        {actions.map(({ id, label, icon, color, disabled, onClick }) => (
          <Li
            key={id}
            className={color === 'danger' ? 'ui-fa-del' : undefined}
            thumb={
              <span className='ui-li-i' aria-hidden>
                {icon}
              </span>
            }
            name={label}
            disabled={disabled}
            onClick={run(onClick)}
          />
        ))}
        {poster && onPosterClick && (
          <Li
            thumb={
              <span className='ui-fa-pk'>
                <Pic kind='p' src={poster} />
              </span>
            }
            name='看大張的封面'
            onClick={run(onPosterClick)}
          />
        )}
      </List>
    </Sheet>
  );
}
