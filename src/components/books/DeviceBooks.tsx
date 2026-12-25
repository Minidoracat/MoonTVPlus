'use client';

import { BookOpen, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  type CachedBookFile,
  deleteCachedBookFile,
  listCachedBookFiles,
} from '@/lib/book-cache.client';

import { Btn, confirmBox, Li, List, Note, Sheet, toast } from '@/components/ui';

import { sizeText, whenText } from './books';

const sizeOf = (files: CachedBookFile[]) =>
  sizeText(files.reduce((sum, file) => sum + file.size, 0));

/** 存在這台裝置的書：看每本佔多少、刪一本或全部刪 */
export default function DeviceBooks({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [files, setFiles] = useState<CachedBookFile[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await listCachedBookFiles();
      setFiles(list.sort((a, b) => b.lastOpenTime - a.lastOpenTime));
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const remove = async (targets: CachedBookFile[], all: boolean) => {
    const [{ title }] = targets;
    const yes = await confirmBox({
      title: all
        ? `刪除這台裝置上的 ${targets.length} 本書？`
        : `刪除「${title}」的檔案？`,
      text: `會空出 ${sizeOf(
        targets
      )}。只刪掉這台裝置上的檔案，書架和讀到哪裡都會留著。下次打開要重新下載。`,
      yes: all ? `刪除 ${targets.length} 本` : '刪除檔案',
      danger: true,
    });
    if (!yes) return;
    try {
      await Promise.all(targets.map((file) => deleteCachedBookFile(file.key)));
    } catch {
      toast('有檔案沒刪掉，再試一次', { bad: true });
    }
    void load();
  };

  let body = (
    <p className='ui-dim ui-bk-tip' role='status'>
      正在算這台裝置上有哪些書…
    </p>
  );
  if (failed) {
    body = (
      <Note kind='bad' title='讀不到這台裝置上的書'>
        瀏覽器沒有讓網站使用儲存空間，可能是正在用無痕視窗。
      </Note>
    );
  } else if (files?.length === 0) {
    body = (
      <p className='ui-dim ui-bk-tip'>
        還沒有書存在這裡。打開過的書會留一份，下次打開比較快。
      </p>
    );
  } else if (files) {
    body = (
      <>
        <p className='ui-dim ui-bk-tip'>
          打開過的書會留一份在這裡，下次打開比較快。總共超過{' '}
          <span className='ui-num'>500 MB</span> 時，會先刪掉最久沒打開的。
        </p>
        <List>
          {files.map((file) => (
            <Li
              key={file.key}
              plain
              icon={BookOpen}
              name={file.title || '沒有書名'}
              sub={
                <>
                  {file.format.toUpperCase() + '　'}
                  <span className='ui-num'>{sizeText(file.size)}</span>
                  {'　'}
                  <span className='ui-bk-no'>
                    {whenText(file.lastOpenTime)}
                  </span>
                </>
              }
              right={
                <Btn
                  sm
                  kind='dt'
                  aria-label={`刪除「${file.title}」的檔案`}
                  onClick={() => remove([file], false)}
                >
                  刪除
                </Btn>
              }
            />
          ))}
        </List>
      </>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='存在這台裝置的書'
      sub={
        files?.length ? (
          <>
            共 <span className='ui-num'>{files.length}</span> 本，用了{' '}
            <span className='ui-num'>{sizeOf(files)}</span>
          </>
        ) : undefined
      }
      foot={
        <>
          <Btn
            icon={RefreshCw}
            onClick={async () => {
              if (await load()) toast('重新算過了');
            }}
          >
            重新整理
          </Btn>
          {!!files?.length && (
            <Btn icon={Trash2} kind='dt' onClick={() => remove(files, true)}>
              全部刪除
            </Btn>
          )}
        </>
      }
    >
      {body}
    </Sheet>
  );
}
