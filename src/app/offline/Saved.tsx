'use client';

// 斷網時抓不到另外下載的程式，播放器要直接包在這一頁裡
import Hls from 'hls.js';
import { BookOpen, CirclePlay } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  type CachedBookFile,
  listCachedBookFiles,
} from '@/lib/book-cache.client';
import { type CompletedTask, downloadDB } from '@/lib/download-db';
import { seiFixLoader } from '@/lib/hls-sei-fix';
import {
  getIndexedDBVideoPlaybackUrl,
  isIndexedDBVideoDownloaded,
} from '@/lib/indexeddb-video-cache';

import { Btn, Li, List, Note, Sheet } from '@/components/ui';

const videoName = ({ title, videoTitle, episodeTitle }: CompletedTask) =>
  videoTitle ? [videoTitle, episodeTitle].filter(Boolean).join(' ') : title;

const size = (bytes = 0) => `${Math.max(1, Math.round(bytes / 1048576))} MB`;

/** 播放器只讀這台裝置存的檔，不需要網路 */
function Player({ task }: { task: CompletedTask }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let hls: Hls | undefined;
    let closed = false;
    let urls: string[] = [];
    const release = () => urls.forEach((url) => URL.revokeObjectURL(url));
    void getIndexedDBVideoPlaybackUrl(
      task.source,
      task.videoId,
      task.episodeIndex
    ).then(({ url, objectUrls = [] }) => {
      urls = objectUrls;
      if (closed) {
        release();
      } else if (!url || !video.current) {
        setFailed(true);
      } else if (Hls.isSupported()) {
        hls = new Hls({ fLoader: seiFixLoader(Hls) });
        hls.on(Hls.Events.ERROR, (_, { fatal }) => fatal && setFailed(true));
        hls.loadSource(url);
        hls.attachMedia(video.current);
      } else {
        video.current.src = url;
      }
    });
    return () => {
      closed = true;
      hls?.destroy();
      release();
    };
  }, [task]);

  return (
    <>
      <video
        ref={video}
        className='ui-yb-v'
        controls
        autoPlay
        playsInline
        onError={() => setFailed(true)}
      />
      {failed && (
        <Note kind='bad' title='這一集播不出來'>
          存下來的檔案可能不完整。連上網路後刪掉重新下載。
        </Note>
      )}
    </>
  );
}

/** PDF 用瀏覽器開；EPUB 瀏覽器看不了，存成檔案給手機的閱讀程式 */
const openBook = ({ blob, title, format }: CachedBookFile) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  if (format === 'pdf') link.target = '_blank';
  else link.download = `${title}.epub`;
  link.click();
  // 新分頁還在讀，晚一點才收回
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
};

/** 存在這台裝置、沒有網路也打得開的影片和書 */
export function Saved() {
  const [saved, setSaved] = useState<{
    videos: CompletedTask[];
    files: number;
    books: CachedBookFile[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState<CompletedTask | null>(null);

  useEffect(() => {
    const read = async () => {
      const [tasks, books] = await Promise.all([
        downloadDB.getCompletedTasks(),
        listCachedBookFiles(),
      ]);
      const kept = await Promise.all(
        tasks.map(
          (task) =>
            task.downloadMode === 'indexeddb' &&
            isIndexedDBVideoDownloaded(
              task.source,
              task.videoId,
              task.episodeIndex
            )
        )
      );
      setSaved({
        videos: tasks.filter((_, index) => kept[index]),
        files: tasks.filter((task) => task.downloadMode !== 'indexeddb').length,
        books: books.sort((a, b) => b.lastOpenTime - a.lastOpenTime),
      });
    };
    read().catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <p className='ui-dim'>
        讀不到這台裝置存的影片和書。關掉其他開著這個網站的分頁，再重新整理。
      </p>
    );
  }
  if (!saved) {
    return (
      <p className='ui-dim' role='status'>
        正在找這台裝置存的影片和書…
      </p>
    );
  }
  const { videos, files, books } = saved;
  return (
    <div>
      {videos.length > 0 && (
        <List title='下載好的影片，現在就能看'>
          {videos.map((task) => (
            <Li
              key={task.id}
              icon={CirclePlay}
              name={videoName(task)}
              sub={task.fileSize ? size(task.fileSize) : undefined}
              onClick={() => setPlaying(task)}
            />
          ))}
        </List>
      )}
      {books.length > 0 && (
        <List title='存在這台裝置的書'>
          {books.map((book) => (
            <Li
              key={book.key}
              icon={BookOpen}
              name={book.title}
              sub={
                book.format === 'pdf'
                  ? `PDF，按了直接看，${size(book.size)}`
                  : `EPUB，按了存成檔案，用閱讀程式打開，${size(book.size)}`
              }
              onClick={() => openBook(book)}
            />
          ))}
        </List>
      )}
      {files > 0 && (
        <p className='ui-dim ui-yb-gap'>
          另外有 {files} 集存在你選的資料夾，用播放軟體打開就能看。
        </p>
      )}
      {!videos.length && !books.length && !files && (
        <p className='ui-dim'>
          這台裝置還沒有存影片或書。有網路時先下載幾集，下次斷網也能看。
        </p>
      )}
      <Sheet
        open={Boolean(playing)}
        onClose={() => setPlaying(null)}
        title={playing && videoName(playing)}
        sub='沒有網路時，看到哪裡不會存起來'
        wide
        foot={
          <Btn wide onClick={() => setPlaying(null)}>
            看完了
          </Btn>
        }
      >
        {playing && <Player task={playing} />}
      </Sheet>
    </div>
  );
}
