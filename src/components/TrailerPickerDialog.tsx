'use client';

import { Clapperboard, ExternalLink, RotateCw } from 'lucide-react';

import '@/styles/ui/film.css';

import type { TMDBVideoItem } from '@/lib/tmdb.client';

import { Finding } from '@/components/detail/Finding';
import {
  sortTrailers,
  trailerSub,
  trailerThumb,
} from '@/components/detail/trailers';
import { Btn, Empty, Li, List, Note, Pic, Sheet } from '@/components/ui';

interface TrailerPickerDialogProps {
  isOpen: boolean;
  title: string;
  videos: TMDBVideoItem[];
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  onRetry?: () => void;
  onSelect: (video: TMDBVideoItem) => void;
}

export default function TrailerPickerDialog({
  isOpen,
  title,
  videos,
  loading = false,
  error = null,
  onClose,
  onRetry,
  onSelect,
}: TrailerPickerDialogProps) {
  let body = (
    <List>
      {sortTrailers(videos).map((video) => (
        <Li
          key={video.id}
          thumb={<Pic src={trailerThumb(video)} kind='b' />}
          name={video.name}
          sub={trailerSub(video)}
          right={<ExternalLink className='ui-ic ui-chev' aria-hidden />}
          onClick={() => onSelect(video)}
        />
      ))}
    </List>
  );
  if (loading) {
    body = <Finding>正在找預告片</Finding>;
  } else if (error) {
    body = (
      <Note
        kind='bad'
        title='拿不到預告片'
        acts={
          onRetry && (
            <Btn sm icon={RotateCw} onClick={onRetry}>
              再試一次
            </Btn>
          )
        }
      >
        {error}
      </Note>
    );
  } else if (!videos.length) {
    body = (
      <Empty icon={Clapperboard} title='還沒有預告片'>
        資料站目前沒有這部片的影片，之後再來看看。
      </Empty>
    );
  }
  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={`《${title}》的預告片`}
      sub='會在新分頁打開影片網站'
    >
      {body}
    </Sheet>
  );
}
