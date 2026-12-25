import { Download, Folder } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { downloadDB } from '@/lib/download-db';

import { Btn, Fold, Li, List, Opts, Range, toast } from '@/components/ui';

import { useSetting, writeSettings } from './settings';

const secondsText = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (!minutes) return `${rest} 秒`;
  return rest ? `${minutes} 分 ${rest} 秒` : `${minutes} 分鐘`;
};

function FolderRow() {
  const [name] = useSetting('filesystemSavePath');
  // 名稱會跟著備份到別台，資料夾本身不會；兩個都在才算選好
  const [folder, setFolder] = useState<string | null | 'fail'>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    downloadDB.readDownloadDir().then(
      (handle) => setFolder(handle?.name ?? null),
      () => setFolder('fail')
    );
  }, []);

  const choose = async () => {
    setBusy(true);
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      await downloadDB.saveDownloadDir(handle);
      writeSettings({ filesystemSavePath: handle.name });
      setFolder(handle.name);
      toast(`選好了：${handle.name}`);
    } catch (error) {
      // 自己按取消不算出錯
      if ((error as Error).name !== 'AbortError') {
        toast('沒有選成功，換一個資料夾再試', { bad: true });
      }
    }
    setBusy(false);
  };

  let sub: ReactNode = '還沒選。選「存到我選的資料夾」時才用得到';
  if (folder === undefined) sub = '正在讀取';
  else if (folder === 'fail') sub = '讀不到之前選的，請再選一次';
  else if (folder && name) sub = <span translate='no'>{folder}</span>;
  return (
    <Li
      plain
      icon={Folder}
      name='選好的資料夾'
      sub={<span role='status'>{sub}</span>}
      right={
        <Btn sm busy={busy} onClick={choose}>
          {folder && name ? '換資料夾' : '選資料夾'}
        </Btn>
      }
    />
  );
}

export default function DownloadSettings() {
  const [place, setPlace] = useSetting('downloadMode');
  const [episodes, setEpisodes] = useSetting('maxConcurrentDownloads');
  const [parts, setParts] = useSetting('downloadThreadsPerTask');
  const [wait, setWait] = useSetting('downloadSegmentTimeout');
  const canChoose = 'showDirectoryPicker' in window;
  return (
    <>
      <h3 className='ui-lt'>下載的片放哪裡</h3>
      <Opts
        label='下載的片放哪裡'
        value={place}
        onChange={setPlace}
        options={[
          {
            value: 'browser',
            label: '存成一個影片檔',
            sub: '放在這台的「下載」資料夾，沒有網路也能看',
          },
          {
            value: 'indexeddb',
            label: '存在網站裡',
            sub: '到「下載」頁打開看，要連網才打得開。清掉瀏覽器資料就會不見',
          },
          {
            value: 'filesystem',
            label: '存到我選的資料夾',
            sub: canChoose
              ? '在下面選一個資料夾'
              : '這個瀏覽器不能用，只有電腦的 Chrome 和 Edge 可以',
            disabled: !canChoose,
          },
        ]}
      />
      <List>
        {canChoose && <FolderRow />}
        <Li
          href='/downloads'
          icon={Download}
          name='管理下載好的片'
          sub='打開、匯出、刪除'
        />
      </List>
      <Fold title='進階' sub='同時下載幾集、等多久'>
        <List>
          <Range
            label='同時下載幾集'
            value={Number(episodes)}
            min={1}
            max={10}
            show={`${episodes} 集`}
            hint='最多 10 集。'
            onChange={(value) => setEpisodes(String(value))}
          />
          <Range
            label='每集分成幾段一起抓'
            value={Number(parts)}
            min={1}
            max={32}
            show={`${parts} 段`}
            hint='最多 32 段。越多越快，也越吃網路。'
            onChange={(value) => setParts(String(value))}
          />
          <Range
            label='一段等多久沒動就重抓'
            value={Number(wait)}
            min={30000}
            max={300000}
            step={10000}
            show={secondsText(Number(wait) / 1000)}
            hint='30 秒到 5 分鐘。網路慢就調長。'
            onChange={(value) => setWait(String(value))}
          />
        </List>
      </Fold>
    </>
  );
}
