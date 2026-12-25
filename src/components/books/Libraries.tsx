'use client';

import {
  Check,
  ChevronDown,
  Layers,
  Library,
  LoaderCircle,
  RefreshCw,
  Unplug,
} from 'lucide-react';

import { Btn, Li, List, Note, Sheet } from '@/components/ui';

import { type LibraryInfo, catalogPath } from './books';

/** 這個書庫是什麼、能怎麼找 */
const about = ({ type, capabilities }: LibraryInfo) => {
  if (capabilities?.lastError)
    return <span className='ui-warn-t'>現在連不上</span>;
  const kind = type === 'legado' ? '一章一章的連載' : '整本的書';
  const { catalogSupported = true, searchSupported = true } =
    capabilities ?? {};
  let way = '沒有分類，也不能搜尋';
  if (catalogSupported && searchSupported) way = '可以按分類找或搜尋';
  else if (catalogSupported) way = '只能按分類找';
  else if (searchSupported) way = '只能用搜尋找';
  return kind + '　' + way;
};

/** 只能搜尋的書庫沒有目錄可以看，直接帶去搜尋 */
const hrefOf = ({ id, capabilities }: LibraryInfo) =>
  capabilities &&
  !capabilities.lastError &&
  !capabilities.catalogSupported &&
  capabilities.searchSupported
    ? `/books/search?sourceId=${encodeURIComponent(id)}`
    : catalogPath(id);

/** 每個書庫都要問過連不連得上，清單有時要等好幾秒 */
export const LibrariesLoading = () => (
  <p className='ui-bk-wl ui-dim' role='status'>
    <LoaderCircle className='ui-ic' aria-hidden />
    正在看每個書庫連不連得上
  </p>
);

/** 書庫清單。給 onPick 是「選一個來搜尋」，不給就是按了進書庫 */
export function LibraryList({
  sources,
  value,
  onPick,
  onOpen,
}: {
  sources: LibraryInfo[];
  /** 現在選的；'' 是全部書庫 */
  value?: string;
  onPick?: (id: string) => void;
  onOpen?: () => void;
}) {
  const check = <Check className='ui-ic' aria-hidden />;
  return (
    <List>
      {onPick && (
        <Li
          icon={Layers}
          name='全部書庫'
          sub='一次找完每一個書庫'
          on={!value}
          aria-pressed={!value}
          right={value ? '' : check}
          onClick={() => onPick('')}
        />
      )}
      {sources.map((source) => {
        const on = value === source.id;
        return (
          <Li
            key={source.id}
            icon={source.capabilities?.lastError ? Unplug : Library}
            name={source.name}
            sub={about(source)}
            on={on}
            right={on ? check : onPick && ''}
            {...(onPick
              ? { 'aria-pressed': on, onClick: () => onPick(source.id) }
              : { href: hrefOf(source), onClick: onOpen })}
          />
        );
      })}
    </List>
  );
}

/** 選書庫的按鈕和面板；每個書庫都寫能不能分類、連不連得上，所以不用原生下拉 */
export function LibraryPicker({
  label,
  title,
  sources,
  failed,
  onRetry,
  value,
  open,
  setOpen,
  onPick,
}: {
  label: string;
  title: string;
  sources: LibraryInfo[] | null;
  failed: boolean;
  onRetry: () => void;
  value: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onPick?: (id: string) => void;
}) {
  const current = sources?.find((source) => source.id === value)?.name;
  const close = () => setOpen(false);
  return (
    <>
      <button
        type='button'
        className='ui-sel'
        aria-haspopup='dialog'
        onClick={() => setOpen(true)}
      >
        <Library className='ui-ic' aria-hidden />
        <span>{label}</span>
        <b>{current ?? (onPick && !value ? '全部書庫' : '選一個')}</b>
        <ChevronDown className='ui-ic' aria-hidden />
      </button>
      <Sheet open={open} onClose={close} title={title}>
        {failed && (
          <Note
            kind='bad'
            title='書庫清單讀不到'
            acts={
              <Btn icon={RefreshCw} onClick={onRetry}>
                再試一次
              </Btn>
            }
          />
        )}
        {!failed && !sources && <LibrariesLoading />}
        {sources && (
          <LibraryList
            sources={sources}
            value={value}
            onPick={
              onPick &&
              ((id) => {
                onPick(id);
                close();
              })
            }
            onOpen={close}
          />
        )}
      </Sheet>
    </>
  );
}
