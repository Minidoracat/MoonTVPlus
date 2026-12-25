import { ChevronDown, ChevronRight, Copy, Info } from 'lucide-react';
import { useState } from 'react';

import { useBangumiProxyScript } from '@/hooks/useBangumiProxyScript';

import {
  Btn,
  Field,
  Fold,
  Li,
  List,
  Opts,
  Sheet,
  toast,
} from '@/components/ui';

import { type SettingKey, useSetting } from './settings';

interface Choice {
  value: string;
  label: string;
  sub: string;
  /** 會連到哪裡，寫在第二行 */
  host?: string;
  /** 網友提供的，連到他的頁面 */
  by?: string;
}

interface Source {
  id: string;
  name: string;
  choices: Choice[];
  main: SettingKey;
  backup: SettingKey;
  mainUrl: SettingKey;
  /** 沒有就是備用的和平常用的共用一個網址 */
  backupUrl?: SettingKey;
  /** 沒填網址時會怎樣 */
  blank: string;
}

const CMLIU = 'https://github.com/cmliu';
const OWN = { label: '自己填網址', sub: '用你自己架的轉接' };
const VIA = {
  label: '由這個網站轉一手',
  sub: '最穩，但比較花伺服器的流量',
};

const SOURCES: Source[] = [
  {
    id: 'list',
    name: '豆瓣片單',
    main: 'doubanDataSource',
    backup: 'doubanDataSourceBackup',
    mainUrl: 'doubanProxyUrl',
    backupUrl: 'doubanProxyUrlBackup',
    blank: '沒填會直接連豆瓣。',
    choices: [
      {
        value: 'direct',
        label: '直接連豆瓣',
        sub: '由伺服器直接去拿',
        host: 'm.douban.com',
      },
      {
        value: 'cors-proxy-zwei',
        label: '公用轉接',
        sub: '網友提供',
        host: 'ciao-cors.is-an.org',
        by: 'https://github.com/bestzwei',
      },
      {
        value: 'cmliussss-cdn-tencent',
        label: '快取一',
        sub: '網友提供，放在騰訊雲',
        host: 'm.douban.cmliussss.net',
        by: CMLIU,
      },
      {
        value: 'cmliussss-cdn-ali',
        label: '快取二',
        sub: '網友提供，放在阿里雲',
        host: 'm.douban.cmliussss.com',
        by: CMLIU,
      },
      { value: 'custom', ...OWN },
    ],
  },
  {
    id: 'image',
    name: '豆瓣海報',
    main: 'doubanImageProxyType',
    backup: 'doubanImageProxyTypeBackup',
    mainUrl: 'doubanImageProxyUrl',
    backupUrl: 'doubanImageProxyUrlBackup',
    blank: '沒填會由這個網站轉一手。',
    choices: [
      {
        value: 'cmliussss-cdn-tencent',
        label: '快取一',
        sub: '網友提供，放在騰訊雲',
        host: 'img.doubanio.cmliussss.net',
        by: CMLIU,
      },
      {
        value: 'cmliussss-cdn-ali',
        label: '快取二',
        sub: '網友提供，放在阿里雲',
        host: 'img.doubanio.cmliussss.com',
        by: CMLIU,
      },
      { value: 'server', ...VIA },
      {
        value: 'direct',
        label: '直接連豆瓣',
        sub: '瀏覽器可能要裝外掛才看得到',
        host: 'doubanio.com',
      },
      {
        value: 'img3',
        label: '豆瓣官方快取',
        sub: '瀏覽器可能要裝外掛才看得到',
        host: 'img3.doubanio.com',
      },
      { value: 'custom', ...OWN },
    ],
  },
  {
    id: 'anime',
    name: '動漫資料',
    main: 'animeDataSource',
    backup: 'animeDataSourceBackup',
    mainUrl: 'animeCustomBaseUrl',
    blank: '沒填會直接連。',
    choices: [
      {
        value: 'direct',
        label: '直接連',
        sub: '由瀏覽器直接去拿',
        host: 'api.bgm.tv',
      },
      { value: 'server-proxy', ...VIA },
      {
        value: 'sakura',
        label: '備用站',
        sub: '原站連不上時可以試試',
        host: 'bgm.lat',
      },
      { value: 'custom-baseurl', ...OWN },
    ],
  },
];

/** 站長有設網址時，沒填的人用的是站長那個 */
const SITE_URLS: Partial<Record<SettingKey, string>> = {
  doubanProxyUrl: 'DOUBAN_PROXY',
  doubanImageProxyUrl: 'DOUBAN_IMAGE_PROXY',
  animeCustomBaseUrl: 'BANGUMI_CUSTOM_BASE_URL',
};

const labelOf = (choices: Choice[], value: string) =>
  choices.find((choice) => choice.value === value)?.label ?? '其他';

function UrlField({
  setting,
  label,
  hint,
  placeholder,
}: {
  setting: SettingKey;
  label: string;
  hint: string;
  placeholder: string;
}) {
  const [value, write] = useSetting(setting);
  return (
    <Field
      type='url'
      inputMode='url'
      autoComplete='off'
      label={label}
      hint={hint}
      placeholder={placeholder}
      value={value}
      onChange={(event) => write(event.target.value)}
    />
  );
}

function SourceChoice({
  source: { choices, blank },
  setting,
  urlSetting,
  label,
}: {
  source: Source;
  setting: SettingKey;
  urlSetting?: SettingKey;
  label: string;
}) {
  const [value, write] = useSetting(setting);
  const by = choices.find((choice) => choice.value === value)?.by;
  const site = urlSetting && SITE_URLS[urlSetting];
  const siteUrl = site && window.RUNTIME_CONFIG?.[site];
  return (
    <>
      <Opts
        label={label}
        value={value}
        onChange={write}
        options={choices.map(({ value: id, label: name, sub, host }) => ({
          value: id,
          label: name,
          sub: (
            <>
              {sub}
              {host && (
                <>
                  <br />
                  <span className='ui-num'>{host}</span>
                </>
              )}
            </>
          ),
        }))}
      />
      {urlSetting && (
        <UrlField
          setting={urlSetting}
          label='自己填的網址'
          placeholder='https://example.com'
          hint={`選「自己填網址」時才用得到，${
            siteUrl ? '沒填會用站長設的網址。' : blank
          }`}
        />
      )}
      {by && (
        <p>
          <Btn kind='q' sm icon={Info} href={by} newTab>
            看看是誰提供的
          </Btn>
        </p>
      )}
    </>
  );
}

function SourceRow({ source }: { source: Source }) {
  const { name, choices } = source;
  const [open, setOpen] = useState(false);
  const [main] = useSetting(source.main);
  const [backup] = useSetting(source.backup);
  return (
    <>
      <Li
        name={name}
        sub={
          <>
            {`平常用\u3000${labelOf(choices, main)}`}
            <br />
            {`連不上時改用\u3000${labelOf(choices, backup)}`}
          </>
        }
        right={
          <>
            <span className='ui-val'>更換</span>
            <ChevronRight className='ui-ic ui-chev' aria-hidden />
          </>
        }
        onClick={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={`${name}從哪裡拿`}
        sub='選好就會生效'
      >
        <div className='ui-stack'>
          <SourceChoice
            source={source}
            setting={source.main}
            urlSetting={source.mainUrl}
            label={`${name}平常用`}
          />
          <Fold title='連不上時改用' sub={labelOf(choices, backup)}>
            <SourceChoice
              source={source}
              setting={source.backup}
              urlSetting={source.backupUrl}
              label={`${name}連不上時改用`}
            />
            {!source.backupUrl && (
              <small>選「自己填網址」時，用的是上面填的那個網址。</small>
            )}
          </Fold>
        </div>
      </Sheet>
    </>
  );
}

function ProxyScript() {
  const { preview, handleToggle, copyScript } = useBangumiProxyScript();
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true);
    try {
      if (await copyScript()) toast('已經複製');
    } catch {
      toast('沒有複製成功，打開上面的程式自己選起來複製', { bad: true });
    }
    setBusy(false);
  };
  return (
    <div className='ui-stack'>
      <div>
        <b>自己架動漫資料的轉接</b>
        <p className='ui-dim'>
          把這段程式貼到 Cloudflare Workers，再把得到的網址填進「動漫資料」。
        </p>
      </div>
      {/* 要知道有沒有打開才去抓程式，所以不用 Fold */}
      <details className='ui-fold' onToggle={handleToggle}>
        <summary>
          <span className='ui-li-t'>
            <b>看這段程式</b>
          </span>
          <ChevronDown className='ui-ic' aria-hidden />
        </summary>
        <pre className='ui-sa-pre' tabIndex={0}>
          {preview}
        </pre>
      </details>
      <div>
        <Btn sm icon={Copy} busy={busy} onClick={copy}>
          複製程式
        </Btn>
      </div>
    </div>
  );
}

export default function SourceSettings() {
  const site = window.RUNTIME_CONFIG ?? {};
  return (
    <>
      <List>
        {SOURCES.map((source) => (
          <SourceRow key={source.id} source={source} />
        ))}
      </List>
      <Fold title='進階' sub='圖片網址、自己架轉接'>
        <UrlField
          setting='tmdbImageBaseUrl'
          label='TMDB 圖片網址'
          placeholder={site.TMDB_IMAGE_BASE_URL || 'https://image.tmdb.org'}
          hint='海報和劇照從這裡讀，沒填就用預設的。'
        />
        <UrlField
          setting='animeImageBaseUrl'
          label='動漫圖片網址'
          placeholder={
            site.BANGUMI_CUSTOM_IMAGE_BASE_URL || 'https://example.com/anime'
          }
          hint='只換圖片的位置，文字資料不受影響。'
        />
        <ProxyScript />
      </Fold>
    </>
  );
}
