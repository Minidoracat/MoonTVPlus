'use client';

import { CircleCheck, CloudDownload, Upload } from 'lucide-react';
import { type DragEvent, useEffect, useRef, useState } from 'react';

import { when } from '@/components/account/notice';
import {
  Btn,
  confirmBox,
  List,
  Note,
  SaveBar,
  Sec,
  toast,
} from '@/components/ui';

import { checkConfigFile, dropBom, mergeConfigFile } from './config-file';
import { AdminHead } from './frame';
import { bind, Full, reason, useDraft } from './kit';

export interface ConfigFileSettings {
  content: string;
  url: string;
  proxy: string;
  autoUpdate: boolean;
}

/** 設定檔：從網址抓、自己改、上傳檔案加進來 */
export function ConfigFileForm({
  saved,
  lastCheck,
  onFetch,
  onSave,
}: {
  saved: ConfigFileSettings;
  /** 上次抓的時間，沒抓過是空字串 */
  lastCheck: string;
  /** 回傳抓到的內容，抓不到就丟出原因 */
  onFetch: (url: string, proxy: string) => Promise<string>;
  onSave: (
    settings: ConfigFileSettings,
    lastCheck: string,
    settle: () => void
  ) => Promise<void>;
}) {
  const { draft, set, changes, reset, settle } = useDraft(saved);
  const f = bind(draft, set);
  const [checkedAt, setCheckedAt] = useState(lastCheck);
  useEffect(() => setCheckedAt(lastCheck), [lastCheck]);
  const [busy, setBusy] = useState<'fetch' | 'save' | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  // 打字打到一半一定是錯的，停下來才檢查，畫面才不會一直跳
  const [settled, setSettled] = useState(draft.content);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(draft.content), 600);
    return () => window.clearTimeout(timer);
  }, [draft.content]);
  const check = checkConfigFile(settled);

  const goToLine = (line: number) => {
    const area = editor.current;
    if (!area) return;
    const lines = area.value.split('\n');
    const start =
      lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    area.focus();
    area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    const height = parseFloat(getComputedStyle(area).lineHeight);
    area.scrollTop = Math.max(0, (line - 4) * height);
  };

  const fetchLatest = async () => {
    if (!draft.url.trim()) {
      toast('先填訂閱網址', { bad: true });
      return;
    }
    setBusy('fetch');
    try {
      const content = dropBom(await onFetch(draft.url, draft.proxy));
      set({ content });
      setSettled(content);
      setCheckedAt(new Date().toISOString());
      toast('抓好了，看過再按儲存');
    } catch (error) {
      toast(`沒有抓到：${reason(error)}`, { bad: true });
    } finally {
      setBusy(null);
    }
  };

  const upload = async (picked?: File) => {
    if (!picked) return;
    if (!picked.name.toLowerCase().endsWith('.json')) {
      toast('只能用 .json 檔', { bad: true });
      return;
    }
    if (draft.content.trim() && !checkConfigFile(draft.content).ok) {
      setSettled(draft.content);
      toast('現在的內容格式有錯，先改好再加檔案', { bad: true });
      return;
    }
    const text = await picked.text().catch(() => '');
    const result = checkConfigFile(text);
    if (!result.ok) {
      toast(`這個檔案不能用：${result.title}`, { bad: true });
      return;
    }
    const merged = mergeConfigFile(draft.content, text);
    if (!merged) {
      toast('這個檔案裡沒有影片來源，不能用', { bad: true });
      return;
    }
    const { total, added, skipped, replaced, others } = merged;
    if (!added && !others) {
      toast(`檔案裡的 ${total} 個來源都已經有了，不用再加`);
      return;
    }
    const yes = await confirmBox({
      title: '把這個檔案加進設定檔？',
      text: [
        `檔案裡有 ${total} 個影片來源，${added} 個是新的。`,
        skipped && `另外 ${skipped} 個網址已經有了，會略過。`,
        replaced && `其中 ${replaced} 個代號和現在的一樣，會換成檔案裡的。`,
        others && '檔案裡的分類、直播這些內容也會換掉現在的。',
        '加進去後還要按儲存才會用。',
      ]
        .filter(Boolean)
        .join(''),
      yes: added ? `加進 ${added} 個來源` : '加進設定檔',
    });
    if (!yes) return;
    set({ content: merged.text });
    setSettled(merged.text);
    toast(
      added ? `加進 ${added} 個來源了，記得儲存` : '加進設定檔了，記得儲存'
    );
  };

  const drop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (event.type === 'drop') void upload(event.dataTransfer.files[0]);
  };

  const save = async () => {
    const result = checkConfigFile(draft.content);
    if (!result.ok) {
      setSettled(draft.content);
      toast(`${result.title}，改好才能儲存`, { bad: true });
      return;
    }
    setBusy('save');
    await onSave(draft, checkedAt, settle);
    setBusy(null);
  };

  return (
    <>
      <AdminHead sub='一次管理很多影片來源、自訂分類和直播來源' />
      <div className='ui-aa-cols ui-r'>
        <Sec title='從網址抓'>
          <div className='ui-aa-form'>
            <Full>
              {f.text('url', '訂閱網址', {
                type: 'url',
                placeholder: 'https://example.com/config.txt',
                hint: '內容是 JSON，並用 Base58 編碼',
              })}
            </Full>
            <Full>
              {f.text('proxy', '抓的時候走代理（選填）', {
                placeholder: 'http://127.0.0.1:7890',
              })}
            </Full>
          </div>
          <div className='ui-acts'>
            <Btn
              icon={CloudDownload}
              busy={busy === 'fetch'}
              onClick={() => void fetchLatest()}
            >
              抓最新的設定
            </Btn>
          </div>
          <p className='ui-dim ui-aa-tip'>
            抓回來先放進編輯區，看過再儲存。
            {checkedAt ? `上次抓是 ${when(checkedAt)}。` : '還沒抓過。'}
          </p>
          <List>
            {f.sw('autoUpdate', '自動更新', '定時從上面的網址抓，抓到就直接用')}
          </List>
        </Sec>
        <div onDragOver={drop} onDrop={drop}>
          <Sec
            title='內容'
            extra={
              <>
                <input
                  ref={file}
                  type='file'
                  accept='.json'
                  hidden
                  onChange={(event) => {
                    void upload(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                <Btn sm icon={Upload} onClick={() => file.current?.click()}>
                  上傳 .json 檔
                </Btn>
              </>
            }
          >
            {!check.ok && (
              <div className='ui-aa-pre'>
                <Note
                  kind='bad'
                  title={check.title}
                  acts={
                    check.line && (
                      <Btn sm onClick={() => goToLine(check.line as number)}>
                        跳到第 {check.line} 行
                      </Btn>
                    )
                  }
                >
                  改好再儲存。儲存前，網站還是用原本的設定。
                </Note>
              </div>
            )}
            <div className='ui-fd'>
              <div className='ui-fd-b'>
                <textarea
                  ref={editor}
                  className='ui-ab-code'
                  rows={18}
                  spellCheck={false}
                  aria-label='設定檔內容'
                  placeholder={'{\n  "api_site": {}\n}'}
                  value={draft.content}
                  onChange={(event) =>
                    set({ content: dropBom(event.target.value) })
                  }
                />
              </div>
            </div>
            {check.ok && (
              <p className='ui-aa-tip' role='status'>
                <span className='ui-ok'>
                  <CircleCheck className='ui-ic' aria-hidden />
                  格式正確
                </span>
                {'　'}
                <span className='ui-num'>{check.sources}</span> 個影片來源
                {'　'}
                <span className='ui-num'>{check.categories}</span> 個分類
              </p>
            )}
            <p className='ui-dim ui-aa-tip ui-only-d'>
              也可以把 .json 檔拖到這裡。
            </p>
          </Sec>
        </div>
      </div>
      <SaveBar
        save='儲存設定檔'
        changes={changes}
        busy={busy === 'save'}
        onSave={save}
        onReset={() => {
          reset();
          setSettled(saved.content);
          setCheckedAt(lastCheck);
        }}
      />
    </>
  );
}
