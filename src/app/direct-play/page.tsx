'use client';

import {
  Cast,
  CircleX,
  FileVideo,
  HardDrive,
  Link2,
  Play,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useState } from 'react';

import '@/styles/ui/play.css';

import { directPlay } from '@/lib/direct-play';
import { goPlay } from '@/lib/play-link';

import PageLayout from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Field, Note } from '@/components/ui';

export default function DirectPlayPage() {
  return (
    <PageLayout title='貼網址播放'>
      <Suspense fallback={null}>
        <DirectPlay />
      </Suspense>
    </PageLayout>
  );
}

function DirectPlay() {
  const router = useRouter();
  const [text, setText] = useState(useSearchParams().get('url') ?? '');
  const { features } = useSite();
  const [problem, setProblem] = useState<'none' | 'netdisk' | 'live' | null>(
    null
  );
  const [opening, setOpening] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = directPlay(text);
    if (!found) {
      setProblem('none');
    } else if (
      found.kind === 'netdisk' &&
      !window.RUNTIME_CONFIG?.NETDISK_TEMP_PLAY_ENABLED
    ) {
      setProblem('netdisk');
    } else if (found.kind === 'live' && !features.webLive) {
      setProblem('live');
    } else {
      setOpening(true);
      goPlay(router, found.href);
    }
  };

  return (
    <div className='ui-pb-dr'>
      <form className='ui-pb-url' onSubmit={submit}>
        <Field
          label='影片網址'
          icon={Link2}
          placeholder='https://example.com/video.m3u8'
          value={text}
          required
          enterKeyHint='go'
          autoComplete='off'
          autoCapitalize='off'
          spellCheck={false}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
        />
        <Btn type='submit' kind='p' wide icon={Play} busy={opening}>
          {opening ? '正在打開' : '播放'}
        </Btn>
        {problem && (
          <div className='ui-pb-er' role='alert'>
            {problem === 'none' ? (
              <Note
                kind='bad'
                title='裡面沒有完整的網址'
                acts={
                  <Btn href={`/search?q=${encodeURIComponent(text.trim())}`}>
                    用這些字搜尋
                  </Btn>
                }
              >
                網址是 http 開頭的一串字。想看某部片，直接搜尋片名就好。
              </Note>
            ) : problem === 'live' ? (
              <Note
                kind='bad'
                title='直播間還不能看'
                acts={
                  features.admin && (
                    <Btn href='/admin?s=weblive'>到後台打開</Btn>
                  )
                }
              >
                {features.admin
                  ? '在後台打開網路直播，回來重新整理這一頁，再貼一次就能看。'
                  : '這個網站沒有對你開放網路直播，請找站長打開。'}
              </Note>
            ) : (
              <Note kind='bad' title='網盤的連結還不能播'>
                這個網站沒有開放播放網盤的連結，請找站長打開。影片檔的網址可以直接播。
              </Note>
            )}
          </div>
        )}
      </form>
      <section>
        <h2>哪些網址可以播</h2>
        <div className='ui-pb-ty'>
          <div>
            <span>
              <FileVideo className='ui-ic' aria-hidden />
            </span>
            <p>
              <b>影片檔的網址</b>
              可以播。網址結尾通常是 <span className='ui-num'>
                .mp4
              </span> 或 <span className='ui-num'>.m3u8</span>
            </p>
          </div>
          <div>
            <span>
              <HardDrive className='ui-ic' aria-hidden />
            </span>
            <p>
              <b>網盤的分享連結</b>
              夸克、UC、百度、天翼、移動、<span className='ui-num'>123</span>、
              <span className='ui-num'>115</span>{' '}
              可以播。有提取碼的話，整段一起貼上
            </p>
          </div>
          <div>
            <span>
              <Cast className='ui-ic' aria-hidden />
            </span>
            <p>
              <b>嗶哩嗶哩直播間的網址</b>
              可以播，要主播正在直播才有畫面
            </p>
          </div>
          <div>
            <span>
              <CircleX className='ui-ic' aria-hidden />
            </span>
            <p>
              <b>一般網頁的網址</b>
              不能播。想看某部片，請用搜尋
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
