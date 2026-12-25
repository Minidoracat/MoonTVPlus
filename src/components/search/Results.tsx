'use client';

import {
  type LucideIcon,
  ArrowUp,
  ExternalLink,
  Eye,
  HardDrive,
  MessageSquarePlus,
  Pencil,
  Play,
  Scissors,
  SearchX,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { getTMDBImageUrl } from '@/lib/tmdb-image-base';

import { useJson } from '@/components/detail/useTmdb';
import { useNav } from '@/components/shell/nav';
import { type ActProps, Act, Avatar, Btn, Pic } from '@/components/ui';

import { withoutSeason } from './filter';

/** 清單的一列要寫的字 */
export interface HitInfo {
  title: string;
  poster: string;
  /** 電影、劇集、動漫 */
  kind: string;
  year?: string;
  episodes?: number;
  /** 例：9 個來源、來源的名字 */
  source?: string;
  hasPrivate?: boolean;
  /** 來源寫的狀態，例：更新到第 16 集 */
  remarks?: string;
  desc?: string;
}

/** 搜尋結果的一列：海報、片名、幾個來源；電腦多兩行簡介 */
export function Hit({
  hit,
  resume,
  onOpen,
}: {
  hit: HitInfo;
  /** 看過的片，多一顆按鈕直接接著看 */
  resume?: { text: string; href: string };
  onOpen: () => void;
}) {
  const updating = hit.remarks?.includes('更新');
  // 上面已經寫「全 12 集」，來源寫的一樣就不再寫一次
  const remarks =
    hit.remarks === `全${hit.episodes}集` ? undefined : hit.remarks;
  const facts = [
    hit.kind,
    hit.year !== 'unknown' && hit.year,
    hit.episodes && hit.episodes > 1
      ? `${updating ? '' : '全 '}${hit.episodes} 集`
      : '',
  ];
  return (
    <div className='ui-fa-hit'>
      <Act aria-haspopup='dialog' onClick={onOpen}>
        <Pic src={hit.poster} />
        <span className='ui-fa-ht'>
          <b>{hit.title}</b>
          <small className='ui-num'>{facts.filter(Boolean).join('　')}</small>
          {hit.source && (
            <small className='ui-num'>
              {hit.source}
              {hit.hasPrivate && '　有私人影庫'}
            </small>
          )}
          {remarks && (
            <small className={updating ? 'ui-ok ui-num' : 'ui-num'}>
              {remarks}
            </small>
          )}
          {hit.desc && <span className='ui-fa-ds'>{hit.desc}</span>}
        </span>
      </Act>
      {resume && (
        <Btn icon={Play} href={resume.href}>
          {resume.text}
        </Btn>
      )}
    </div>
  );
}

/** 還在找的時候排在清單最後面 */
export function HitSkel({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className='ui-fa-hit' aria-hidden>
          <div className='ui-fa-hs'>
            <i className='ui-sk' />
            <span>
              <i className='ui-sk' />
              <i className='ui-sk' />
              <i className='ui-sk' />
            </span>
          </div>
        </div>
      ))}
    </>
  );
}

/** 找到幾個、找了多少，右邊放按鈕 */
export function FoundBar({
  title,
  sub,
  children,
}: {
  title: ReactNode;
  sub: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className='ui-fa-st'>
      <div role='status' className='ui-num'>
        <b>{title}</b>
        <small>{sub}</small>
      </div>
      {children && <div className='ui-row'>{children}</div>}
    </div>
  );
}

/** 找演員、導演時，最上面先看到這個人 */
export function Who({ name, sub }: { name: string; sub: ReactNode }) {
  const { data } = useJson<{ person?: { profile_path?: string } }>(
    `/api/tmdb/search?query=${encodeURIComponent(name)}`
  );
  const photo = data?.person?.profile_path;
  return (
    <div className='ui-fa-who'>
      <Avatar name={name} src={photo && getTMDBImageUrl(photo, 'w185')} />
      <div>
        <h2>{name}</h2>
        <p className='ui-dim ui-num'>{sub}</p>
      </div>
      <Btn
        icon={ExternalLink}
        href={`https://baike.baidu.com/item/${encodeURIComponent(name)}`}
        newTab
      >
        看百科
      </Btn>
    </div>
  );
}

/** 一件可以試的事，配一顆按鈕 */
export function Step({
  icon: Icon,
  title,
  sub,
  children,
  ...act
}: ActProps & { icon: LucideIcon; title: string; sub: ReactNode }) {
  return (
    <div className='ui-fa-step'>
      <Icon className='ui-ic' aria-hidden />
      <div>
        <b>{title}</b>
        <small className='ui-num'>{sub}</small>
      </div>
      <Btn {...act}>{children}</Btn>
    </div>
  );
}

/** 請站長補片；這個人不能求片就不出現 */
export function AskStep({
  query,
  title,
  sub,
}: {
  query: string;
  title: string;
  sub: string;
}) {
  const { find } = useNav();
  if (!find.some((item) => item.key === 'request')) return null;
  return (
    <Step
      icon={MessageSquarePlus}
      title={title}
      sub={sub}
      href={`/movie-request?q=${encodeURIComponent(query)}`}
    >
      求片
    </Step>
  );
}

/** 這部片的原文片名；查不到，或和打的字一樣就是空字串 */
const useOriginalTitle = (query: string) => {
  const [name, setName] = useState('');
  useEffect(() => {
    let live = true;
    setName('');
    const load = async () => {
      const text = withoutSeason(query) || query;
      const response = await fetch(
        `/api/tmdb/search?query=${encodeURIComponent(text)}`
      );
      if (!response.ok) return;
      const [first] = (await response.json()).results ?? [];
      const original: string =
        first?.original_title || first?.original_name || '';
      if (live && original.toLowerCase() !== text.toLowerCase()) {
        setName(original);
      }
    };
    // 查不到原文片名就少一個建議，其他的照樣能用
    if (query) load().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [query]);
  return name;
};

/** 沒找到：一件事一顆按鈕，不讓人停在這裡 */
export function NotFound({
  query,
  person,
  sources,
  partial,
  privateOnly,
  children,
  onFind,
  onPerson,
  onPartial,
  onAll,
}: {
  query: string;
  /** 這次是找演員、導演 */
  person: boolean;
  /** 找過幾個來源；不知道就是 0 */
  sources: number;
  /** 片名只對到一部分的有幾部 */
  partial: number;
  privateOnly: boolean;
  /** 接在後面的其他辦法 */
  children?: ReactNode;
  onFind: (query: string) => void;
  /** 換成找片名（或找人） */
  onPerson: () => void;
  onPartial: () => void;
  onAll: () => void;
}) {
  const short = person ? '' : withoutSeason(query);
  const original = useOriginalTitle(person ? '' : query);
  let searched = '來源都找過了。可以這樣試：';
  if (privateOnly) searched = '只找了私人影庫。可以這樣試：';
  else if (sources > 1) {
    searched = `${sources} 個來源都找過了。可以這樣試：`;
  }
  return (
    <>
      <div className='ui-fa-no' role='status'>
        <SearchX className='ui-ic' aria-hidden />
        <h2>沒找到「{query}」</h2>
        <p className='ui-dim ui-num'>{searched}</p>
      </div>
      <div className='ui-list ui-fa-steps'>
        {privateOnly && (
          <Step
            icon={HardDrive}
            title='不只找私人影庫'
            sub='外面的來源也一起找'
            onClick={onAll}
          >
            全部都找
          </Step>
        )}
        {short && (
          <Step
            icon={Scissors}
            title='拿掉「第幾季」'
            sub='只用片名找，比較容易找到'
            onClick={() => onFind(short)}
          >
            再找一次
          </Step>
        )}
        {original && (
          <Step
            icon={Pencil}
            title='換個片名'
            sub={`原文片名是「${original}」`}
            onClick={() => onFind(original)}
          >
            換這個找
          </Step>
        )}
        {person && (
          <Step
            icon={Pencil}
            title='這是片名？'
            sub='剛才是找演員和導演'
            onClick={onPerson}
          >
            改找片名
          </Step>
        )}
        {partial > 0 && (
          <Step
            icon={Eye}
            title={`有 ${partial} 部片名只對到一部分`}
            sub='現在只顯示片名完全符合的'
            onClick={onPartial}
          >
            列出來
          </Step>
        )}
        {children}
      </div>
    </>
  );
}

/** 捲下去才出現 */
export function ToTop({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className='ui-fa-up'>
      <Btn
        sm
        icon={ArrowUp}
        onClick={() => document.body.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        回到最上面
      </Btn>
    </div>
  );
}
