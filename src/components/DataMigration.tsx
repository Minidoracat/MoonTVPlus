'use client';

import { Check, Download, FolderOpen, RefreshCw, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { when } from './account/notice';
import { AdminHead } from './admin/frame';
import { Secret } from './admin/kit';
import { Bar, Btn, Field, Kv, List, Note, Sheet, Sw, toast } from './ui';

const CONTENTS = [
  '後台的全部設定',
  '使用者和密碼',
  '播放紀錄',
  '收藏',
  '搜尋紀錄',
  '音樂歌單',
];
const CONFIRM = '全部取代';

interface Progress {
  phase: string;
  current: number;
  total: number;
}

const PHASES: Record<string, string> = {
  clearing: '正在清空現在的資料',
  importing: '正在寫入檔案裡的使用者',
  collecting: '正在收集使用者的資料',
  serializing: '正在整理',
  compressing: '正在壓縮',
  encrypting: '正在加密',
  completed: '快好了',
};

/** 伺服器每秒回報做到哪；回傳關掉用的函式 */
const watch = (
  operation: 'export' | 'import',
  onProgress: (progress: Progress) => void
) => {
  const source = new EventSource(
    `/api/admin/data_migration/progress?operation=${operation}`
  );
  source.onmessage = (event) => onProgress(JSON.parse(event.data));
  return () => source.close();
};

const Doing = ({ progress }: { progress: Progress | null }) => (
  <div className='ui-ab-scan' role='status'>
    <p>
      <b>
        {progress ? PHASES[progress.phase] ?? '正在處理' : '正在準備'}
        {!!progress?.total && progress.phase !== 'clearing' && (
          <span className='ui-num'>
            {'　'}
            {progress.current} / {progress.total}
          </span>
        )}
      </b>
    </p>
    <Bar
      label='進度'
      value={progress?.total ? progress.current / progress.total : 0}
    />
  </div>
);

const DataMigration = ({
  onRefreshConfig,
}: {
  onRefreshConfig?: () => Promise<void>;
}) => {
  const [exportPassword, setExportPassword] = useState('');
  const [manga, setManga] = useState(true);
  const [books, setBooks] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [doing, setDoing] = useState<'export' | 'import' | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [failed, setFailed] = useState<{ why: string; safe: boolean } | null>(
    null
  );
  const [result, setResult] = useState<{
    importedUsers: number;
    /** 網站換回舊版時，伺服器不會給 */
    failedUsers?: string[];
    importedMangaData: boolean;
    importedBookData: boolean;
    timestamp: string;
    serverVersion: string;
  } | null>(null);
  /** 匯入中按返回鍵時，把進度畫面重新掛一次，才擋得住下一次返回 */
  const [held, setHeld] = useState(0);
  const picker = useRef<HTMLInputElement>(null);

  // 匯入中關掉分頁，網站會停在資料清掉一半的樣子
  useEffect(() => {
    if (doing !== 'import') return undefined;
    const stay = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [doing]);

  const exportData = async () => {
    setDoing('export');
    setProgress(null);
    const stop = watch('export', setProgress);
    try {
      const response = await fetch('/api/admin/data_migration/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: exportPassword,
          includeMangaData: manga,
          includeBookData: books,
        }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `伺服器回應 ${response.status}`);
      }
      const name = response.headers
        .get('content-disposition')
        ?.match(/filename="(.+)"/)?.[1];
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name || 'moontv-backup.dat';
      link.click();
      URL.revokeObjectURL(url);
      setExportPassword('');
      toast('備份檔下載好了，檔案和密碼都要收好');
    } catch (error) {
      toast(`沒有匯出成功：${(error as Error).message}`, { bad: true });
    }
    stop();
    setDoing(null);
  };

  const importData = async () => {
    if (!file) return;
    setDoing('import');
    setProgress(null);
    setFailed(null);
    const stop = watch('import', setProgress);
    let safe = false;
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('password', importPassword);
      const response = await fetch('/api/admin/data_migration/import', {
        method: 'POST',
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const why = data.error || `伺服器回應 ${response.status}`;
        // 檢查檔案、密碼和解壓縮都在清空之前，這幾種錯誤時現在的資料還在
        const broken = /unexpected end of file|incorrect|invalid/i.test(why);
        safe = [400, 401, 403, 503].includes(response.status) || broken;
        throw new Error(
          broken ? '檔案打不開，密碼不對，或不是這個網站匯出的檔案' : why
        );
      }
      setResult(data);
    } catch (error) {
      setFailed({ why: (error as Error).message, safe });
    }
    stop();
    setDoing(null);
  };

  const reload = async () => {
    await onRefreshConfig?.();
    window.location.reload();
  };

  return (
    <>
      <AdminHead sub='換主機或備份時用，只有站長看得到' />
      <div className='ui-ab-b'>
        <div className='ui-ab-io'>
          <section className='ui-ab-b'>
            <h2>匯出</h2>
            <p className='ui-dim'>把整站的資料存成一個加密的檔案。</p>
            <ul className='ui-ab-ck'>
              {CONTENTS.map((name) => (
                <li key={name}>
                  <Check className='ui-ic' aria-hidden />
                  {name}
                </li>
              ))}
            </ul>
            <List>
              <Sw
                name='漫畫書架和紀錄'
                checked={manga}
                disabled={!!doing}
                onChange={setManga}
              />
              <Sw
                name='電子書書架和紀錄'
                checked={books}
                disabled={!!doing}
                onChange={setBooks}
              />
            </List>
            <Secret
              label='替檔案設一個密碼'
              hint='匯入時要用同一個。忘記就打不開了'
              value={exportPassword}
              onChange={setExportPassword}
            />
            {doing === 'export' && <Doing progress={progress} />}
            <div>
              <Btn
                kind='p'
                icon={Download}
                busy={doing === 'export'}
                disabled={!exportPassword.trim() || !!doing}
                onClick={exportData}
              >
                下載備份檔
              </Btn>
            </div>
          </section>

          <section className='ui-ab-b'>
            <h2>匯入</h2>
            <Note kind='bad' title='會先清掉現在全部的資料'>
              使用者、紀錄、收藏和設定都會換成檔案裡的，不能復原。檔案裡沒有的使用者會整個刪掉。檔案沒附漫畫或電子書時，留下來的人書架和進度不變。建議先匯出一份再匯入。
            </Note>
            <input
              ref={picker}
              type='file'
              accept='.dat'
              hidden
              aria-label='選擇備份檔'
              onChange={(event) => {
                const next = event.target.files?.[0];
                event.target.value = '';
                if (!next) return;
                setFile(next);
                setFailed(null);
              }}
            />
            <div className='ui-ab-cp'>
              <span role='status'>
                <b>{file ? file.name : '還沒選備份檔'}</b>
                <small>
                  {file ? (
                    <>
                      <span className='ui-num'>
                        {Math.ceil(file.size / 1024).toLocaleString()}
                      </span>{' '}
                      KB
                    </>
                  ) : (
                    '這個網站匯出的 .dat 檔'
                  )}
                </small>
              </span>
              <Btn
                sm
                icon={FolderOpen}
                onClick={() => picker.current?.click()}
              >
                {file ? '換一個檔案' : '選檔案'}
              </Btn>
            </div>
            <Secret
              label='這個檔案的密碼'
              value={importPassword}
              onChange={setImportPassword}
            />
            <Field
              label={`輸入「${CONFIRM}」才能匯入`}
              value={typed}
              placeholder={CONFIRM}
              autoComplete='off'
              onChange={(event) => setTyped(event.target.value)}
            />
            {failed && (
              <Note
                kind='bad'
                title={
                  failed.safe
                    ? '沒有匯入，現在的資料都還在'
                    : '匯入到一半停了，現在的資料可能已經清掉'
                }
              >
                {failed.why}。
                {!failed.safe &&
                  '先不要離開這一頁，確認伺服器正常後，用同一個檔案再匯入一次。'}
              </Note>
            )}
            <div>
              <Btn
                kind='d'
                icon={Upload}
                disabled={
                  !file ||
                  !importPassword.trim() ||
                  typed.trim() !== CONFIRM ||
                  !!doing
                }
                onClick={importData}
              >
                清空並匯入
              </Btn>
            </div>
          </section>
        </div>
      </div>

      {doing === 'import' && (
        <Sheet
          key={held}
          open
          onClose={() => setHeld(held + 1)}
          className='ui-ab-busy'
          title='正在匯入'
          sub='先不要關掉這一頁，也不要重新整理。'
        >
          <Doing progress={progress} />
        </Sheet>
      )}
      {result && (
        <Sheet
          open
          onClose={reload}
          className='ui-ab-busy'
          title='匯入完成'
          foot={
            <Btn kind='p' icon={RefreshCw} onClick={reload}>
              重新整理
            </Btn>
          }
        >
          {!!result.failedUsers?.length && (
            <Note
              kind='bad'
              title={`有 ${result.failedUsers.length} 個人沒有匯入完整`}
            >
              {result.failedUsers.join('、')}
              。可能是檔案裡沒有他們的資料，或存的時候出錯。到「使用者」看帳號還在不在
            </Note>
          )}
          <Kv
            rows={[
              ['使用者', `${result.importedUsers} 個`],
              ['備份時間', when(result.timestamp)],
              ['網站版本', result.serverVersion],
              [
                '漫畫',
                result.importedMangaData
                  ? '有匯入'
                  : '檔案沒附，原本的書架和進度留著',
              ],
              [
                '電子書',
                result.importedBookData
                  ? '有匯入'
                  : '檔案沒附，原本的書架和進度留著',
              ],
            ]}
          />
        </Sheet>
      )}
    </>
  );
};

export default DataMigration;
