'use client';

import { MessageSquarePlus, Play, Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';

import '@/styles/ui/film.css';

import { playHref } from '@/lib/play-link';
import type { MovieRequest } from '@/lib/types';

import PageLayout, { Zone } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Empty, Note, Sec, toast } from '@/components/ui';

import Ask from './Ask';
import HotMovies from './HotMovies';
import { requestName, watchTarget } from './match';
import { KIND, Line, Row, since } from './parts';
import { LoadError, RowSkel, useJson } from '../private-library/load';

export default function Requests({
  cooldown,
}: {
  /** 幾秒可以求一部，0 是不限 */
  cooldown: number;
}) {
  const { features } = useSite();
  const router = useRouter();
  const keyword = useSearchParams().get('q');
  const { data, error, retry } = useJson<{ requests: MovieRequest[] }>(
    '/api/movie-requests?my=true'
  );
  const mine = data?.requests;

  if (features.request && keyword !== null) {
    return (
      <PageLayout
        className='ui-fb'
        title='我要求片'
        back='/movie-request'
        find={null}
      >
        <Ask
          keyword={keyword}
          mine={mine ?? []}
          cooldown={cooldown}
          onChange={retry}
          onSent={(text) => {
            retry();
            toast(text);
            router.push('/movie-request');
          }}
        />
      </PageLayout>
    );
  }

  const ask = (
    <Btn kind='p' icon={Plus} href='/movie-request?q='>
      我要求片
    </Btn>
  );
  const pending = (mine ?? [])
    .filter(({ status }) => status === 'pending')
    .sort((a, b) => b.createdAt - a.createdAt);
  const added = (request: MovieRequest) =>
    request.fulfilledAt ?? request.updatedAt;
  const done = (mine ?? [])
    .filter(({ status }) => status === 'fulfilled')
    .sort((a, b) => added(b) - added(a));

  const row = (request: MovieRequest, state: string[], acts?: ReactNode) => (
    <Row
      key={request.id}
      poster={request.poster}
      name={requestName(request)}
      acts={acts}
    >
      <Line
        parts={[
          request.season ? `第 ${request.season} 季` : KIND[request.mediaType],
          request.year,
          !request.tmdbId && '照你打的片名求的',
        ]}
      />
      <Line parts={state} />
    </Row>
  );

  let body = <RowSkel pic count={4} />;
  if (error && !mine) {
    body = (
      <LoadError title='求過的片現在讀不到' onRetry={retry}>
        求過的都還在，只是這次沒有讀到。
      </LoadError>
    );
  } else if (mine?.length === 0) {
    body = (
      <>
        {features.request && (
          <Empty
            icon={MessageSquarePlus}
            title='站上找不到的片，可以請站長加'
            acts={ask}
          >
            輸入片名送出就好。片子加進來時會通知你，也會出現在這裡。
          </Empty>
        )}
        <HotMovies />
      </>
    );
  } else if (mine) {
    body = (
      <div className='ui-fb-2'>
        {pending.length > 0 && (
          <Sec title='等待中'>
            <div className='ui-fb-l ui-one'>
              {pending.map((request) =>
                row(request, [
                  `${since(request.createdAt)}求的`,
                  request.requestCount > 1
                    ? `${request.requestCount} 個人想看`
                    : '目前只有你在等',
                ])
              )}
            </div>
          </Sec>
        )}
        {done.length > 0 && (
          <Sec title='已加入'>
            <div className='ui-fb-l ui-one'>
              {done.map((request) =>
                row(
                  request,
                  [`${since(added(request))}加入的`],
                  <Btn sm icon={Play} href={playHref(watchTarget(request))}>
                    去看
                  </Btn>
                )
              )}
            </div>
          </Sec>
        )}
      </div>
    );
  }

  return (
    <PageLayout
      className='ui-fb'
      title='求片'
      zone={
        <Zone
          title='求片'
          right={features.request && mine?.length !== 0 && ask}
        />
      }
    >
      {!features.request && (
        <Note
          kind='warn'
          title='站長暫時不收新的求片'
          acts={<Btn href='/search'>先搜尋看看</Btn>}
        >
          以前求過的還是會繼續處理，加進來時會通知你。
        </Note>
      )}
      {body}
    </PageLayout>
  );
}
