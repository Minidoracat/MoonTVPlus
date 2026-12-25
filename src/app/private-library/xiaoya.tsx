'use client';

import {
  ChevronRight,
  FileVideo,
  Folder,
  FolderOpen,
  House,
  Play,
  SearchX,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';

import { playHref } from '@/lib/play-link';
import { base58Encode } from '@/lib/utils';
import { parseVideoFileName } from '@/lib/video-parser';

import { useSite } from '@/components/SiteProvider';
import { Btn, Empty, Li, List, SearchBox, Sec } from '@/components/ui';

import { LoadError, RowSkel, useJson } from './load';

interface Entry {
  name: string;
  path: string;
}

const VIDEO = /\.(mp4|mkv|avi|m3u8|flv|ts|mov|wmv|webm)$/i;

const folderHref = (path: string) =>
  `/private-library?${new URLSearchParams({ source: 'xiaoya', path })}`;

/** 小雅用「資料夾＋檔名」找片；片名拿資料夾的名字，去掉 (年份) {tmdb-編號} */
const fileHref = (path: string) => {
  const parts = path.split('/').filter(Boolean);
  const file = parts.pop() ?? '';
  const folder = (parts[parts.length - 1] ?? '')
    .replace(/\s*\(\d{4}\)\s*\{tmdb-\d+\}$/i, '')
    .trim();
  const href = playHref({
    source: 'xiaoya',
    id: base58Encode(`/${parts.join('/')}`),
    title: folder || file,
  });
  return `${href}&fileName=${encodeURIComponent(file)}`;
};

const PLAY = (
  <span className='ui-fb-go'>
    <Play className='ui-ic' aria-hidden />
    播放
  </span>
);

function Failed({ onRetry }: { onRetry: () => void }) {
  const { features } = useSite();
  return (
    <LoadError
      title='小雅現在連不上'
      onRetry={onRetry}
      acts={features.admin && <Btn href='/admin?s=xiaoya'>看小雅的設定</Btn>}
    >
      可能是那台主機沒開，或這裡的網路連不過去。
    </LoadError>
  );
}

export function XiaoyaFolder({ path }: { path: string }) {
  const { data, error, retry } = useJson<{ folders: Entry[]; files: Entry[] }>(
    `/api/xiaoya/browse?path=${encodeURIComponent(path)}`
  );
  const parts = path.split('/').filter(Boolean);
  const parent = `/${parts.slice(0, -1).join('/')}`;
  const folders = data?.folders ?? [];
  const files = data?.files ?? [];

  let body = <RowSkel count={8} />;
  if (error) body = <Failed onRetry={retry} />;
  else if (data && !folders.length && !files.length) {
    body = (
      <Empty
        icon={FolderOpen}
        title='這個資料夾裡沒有影片'
        acts={parts.length > 0 && <Btn href={folderHref(parent)}>回上一層</Btn>}
      >
        可以回上一層看別的，或直接打片名找。
      </Empty>
    );
  } else if (data) {
    body = (
      <div
        className={
          folders.length && files.length ? 'ui-fb-src ui-fb-fo' : undefined
        }
      >
        {folders.length > 0 && (
          <Sec title='資料夾'>
            <List>
              {folders.map((folder) => (
                <Li
                  key={folder.path}
                  icon={Folder}
                  name={folder.name}
                  href={folderHref(folder.path)}
                />
              ))}
            </List>
          </Sec>
        )}
        {files.length > 0 && (
          <Sec title='影片'>
            <List>
              {files.map((file) => {
                const { episode, isOVA } = parseVideoFileName(file.name);
                return (
                  <Li
                    key={file.path}
                    icon={FileVideo}
                    name={
                      episode && !isOVA ? (
                        <>
                          第 <span className='ui-num'>{episode}</span> 集
                        </>
                      ) : (
                        file.name
                      )
                    }
                    sub={episode && !isOVA ? file.name : undefined}
                    right={PLAY}
                    href={fileHref(file.path)}
                  />
                );
              })}
            </List>
          </Sec>
        )}
      </div>
    );
  }

  return (
    <>
      <nav className='ui-fb-cr' aria-label='目前的資料夾'>
        {['', ...parts].map((name, index) => {
          const label = index ? name : '最上層';
          if (index === parts.length) {
            return (
              <b key={index} aria-current='page'>
                {label}
              </b>
            );
          }
          return (
            <Fragment key={index}>
              <Link
                href={folderHref(`/${parts.slice(0, index).join('/')}`)}
                prefetch={false}
              >
                {!index && <House className='ui-ic' aria-hidden />}
                <span>{label}</span>
              </Link>
              <ChevronRight className='ui-ic' aria-hidden />
            </Fragment>
          );
        })}
      </nav>
      {body}
    </>
  );
}

export function XiaoyaSearch({ keyword }: { keyword: string }) {
  const router = useRouter();
  const [text, setText] = useState(keyword);
  useEffect(() => setText(keyword), [keyword]);
  const { data, error, retry } = useJson<{ videos: Entry[] }>(
    keyword ? `/api/xiaoya/search?keyword=${encodeURIComponent(keyword)}` : null
  );

  let body = <p className='ui-dim'>打片名或資料夾的名字，整個小雅都會找。</p>;
  if (error) body = <Failed onRetry={retry} />;
  else if (keyword && !data) body = <RowSkel count={6} />;
  else if (data && !data.videos.length) {
    body = (
      <Empty icon={SearchX} title={`小雅裡沒有找到「${keyword}」`}>
        換個寫法再找一次，例如只打片名的前兩個字，或打原文片名。
      </Empty>
    );
  } else if (data) {
    body = (
      <>
        <p className='ui-dim' role='status'>
          找到 <span className='ui-num'>{data.videos.length}</span>{' '}
          個。資料夾按了會打開，影片按了直接播。
        </p>
        <List>
          {data.videos.map((entry, index) => {
            const video = VIDEO.test(entry.name);
            const place = entry.path.split('/').filter(Boolean).slice(0, -1);
            return (
              <Li
                key={index}
                icon={video ? FileVideo : Folder}
                name={entry.name}
                sub={place.join('／')}
                right={video ? PLAY : undefined}
                href={video ? fileHref(entry.path) : folderHref(entry.path)}
              />
            );
          })}
        </List>
      </>
    );
  }

  return (
    <div className='ui-stack ui-fb-w'>
      <SearchBox
        value={text}
        placeholder='輸入片名'
        autoFocus={!keyword}
        onChange={setText}
        onSubmit={(next) =>
          next === keyword
            ? retry()
            : router.replace(
                `/private-library?${new URLSearchParams({
                  source: 'xiaoya',
                  q: next,
                })}`
              )
        }
      />
      {body}
    </div>
  );
}
