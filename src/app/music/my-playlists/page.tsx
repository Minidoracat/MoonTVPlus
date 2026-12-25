'use client';

import {
  CloudOff,
  Ellipsis,
  ListMusic,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  type SavedSong,
  type UserPlaylist,
  changePlaylists,
  usePlaylists,
  usePlaylistSongs,
} from '@/lib/music/playlists';
import { mapSong } from '@/lib/music/shared';
import type { Song } from '@/lib/music/types';

import MusicPage from '@/components/music/MusicPage';
import NewPlaylist from '@/components/music/NewPlaylist';
import { Sleeve } from '@/components/music/Sleeve';
import { SongDetail } from '@/components/music/SongDetail';
import SongList, { SongSkel } from '@/components/music/SongList';
import {
  Btn,
  confirmBox,
  Empty,
  Li,
  List,
  Sheet,
  toast,
} from '@/components/ui';

const PATH = '/music/my-playlists';

const Count = ({ playlist }: { playlist: UserPlaylist }) => (
  <>
    <span className='ui-num'>{playlist.song_count ?? 0}</span> 首
    {playlist.description && '　' + playlist.description}
  </>
);

/** 一個歌單：頁首和裡面的歌 */
function Mine({
  playlist,
  onGone,
}: {
  playlist: UserPlaylist;
  onGone: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const path = `playlists/${playlist.id}/songs`;
  const { data, error, reload } = usePlaylistSongs(playlist.id);
  // 首數以裡面實際讀到的為準
  const count = data?.length ?? playlist.song_count ?? 0;

  const putBack = async (song: SavedSong, last: boolean) => {
    try {
      await changePlaylists('POST', path, { song });
      // 伺服器只會往後面加，回不到原本的位置就說清楚
      toast(`「${song.name}」加回來了${last ? '' : '，排在最後面'}`);
    } catch (reason) {
      toast(`沒有加回來：${(reason as Error).message}`, { bad: true });
    }
  };

  const remove = async (target: Song) => {
    const index = data?.findIndex((song) => song.songId === target.id) ?? -1;
    const song = data?.[index];
    if (!data || !song) return;
    try {
      await changePlaylists(
        'DELETE',
        `${path}?songId=${encodeURIComponent(song.songId)}`
      );
      toast(`已移除「${song.name}」`, {
        act: '復原',
        onAct: () => void putBack(song, index === data.length - 1),
      });
    } catch (reason) {
      toast(`「${song.name}」沒有移除：${(reason as Error).message}`, {
        bad: true,
      });
    }
  };

  const removeAll = async () => {
    setMenu(false);
    const sure = await confirmBox({
      title: `刪除「${playlist.name}」？`,
      text: count
        ? `歌單和裡面的 ${count} 首紀錄會一起刪掉，刪了就回不來。`
        : '這個歌單還沒有歌，刪了就回不來。',
      yes: '刪除歌單',
      danger: true,
    });
    if (!sure) return;
    setDeleting(true);
    try {
      await changePlaylists('DELETE', `playlists/${playlist.id}`);
      onGone();
      toast(`已刪除「${playlist.name}」`);
    } catch (reason) {
      setDeleting(false);
      toast(`「${playlist.name}」沒有刪掉：${(reason as Error).message}`, {
        bad: true,
      });
    }
  };

  const songs = (data ?? []).map((song) =>
    mapSong({
      ...song,
      id: song.songId,
      platform: song.source,
      pic: song.cover,
      duration: song.durationSec,
    })
  );

  return (
    <>
      <SongDetail
        art={<Sleeve className='ui-mu-hc' src={playlist.cover} />}
        name={playlist.name}
        meta={
          <>
            <span className='ui-num'>{count}</span> 首
            {playlist.description && (
              <>
                <br />
                {playlist.description}
              </>
            )}
          </>
        }
        songs={songs}
        act={
          <Btn
            icon={Ellipsis}
            busy={deleting}
            aria-haspopup='dialog'
            onClick={() => setMenu(true)}
          >
            更多
          </Btn>
        }
      >
        {songs.length ? (
          <SongList
            songs={songs}
            extra='source'
            onRemove={(song) => void remove(song)}
          />
        ) : error ? (
          <div className='ui-list'>
            <Empty
              icon={CloudOff}
              title='這個歌單暫時讀不到'
              acts={
                <Btn kind='p' icon={RefreshCw} onClick={() => void reload()}>
                  再試一次
                </Btn>
              }
            >
              裡面的歌都還在，過一會兒再試。
            </Empty>
          </div>
        ) : data ? (
          <div className='ui-list'>
            <Empty
              icon={ListMusic}
              title='這個歌單還沒有歌'
              acts={
                <Btn kind='p' href='/music/rankings'>
                  去排行榜找歌
                </Btn>
              }
            >
              到排行榜或搜尋找歌，按「更多」再按「收藏到歌單」。
            </Empty>
          </div>
        ) : (
          <SongSkel count={6} />
        )}
      </SongDetail>
      <Sheet
        open={menu}
        onClose={() => setMenu(false)}
        title={playlist.name}
        sub={<Count playlist={{ ...playlist, song_count: count }} />}
      >
        <List>
          <Li
            icon={Trash2}
            className='ui-mu-rm'
            name='刪除歌單'
            sub={
              count
                ? `連同裡面的 ${count} 首紀錄，會先問一次`
                : '會先問一次'
            }
            onClick={() => void removeAll()}
          />
        </List>
      </Sheet>
    </>
  );
}

export default function MusicMyPlaylistsPage() {
  const router = useRouter();
  const asked = useSearchParams().get('id');
  const { data: all, error, reload } = usePlaylists();
  // 剛刪掉的：清單重讀、網址換掉都要一點時間，先當它不在，才不會閃「找不到」
  const [gone, setGone] = useState<string>();
  const id = asked === gone ? null : asked;
  const data = all?.filter((playlist) => playlist.id !== gone);
  const [making, setMaking] = useState(false);
  // 兩欄並排時右邊不能空著，沒挑就先開第一個
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1100px)');
    const update = () => setWide(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const leave = (playlist: UserPlaylist) => {
    setGone(playlist.id);
    // 等刪除的時候可能已經去別頁了，不要把人拉回來
    const now = new URLSearchParams(window.location.search).get('id');
    if (now === playlist.id) router.replace(PATH);
  };

  const picked = id
    ? data?.find((playlist) => playlist.id === id)
    : wide
      ? data?.[0]
      : undefined;

  let body;
  if (error) {
    body = (
      <Empty
        icon={CloudOff}
        title='你的歌單暫時讀不到'
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={() => void reload()}>
            再試一次
          </Btn>
        }
      >
        歌單和裡面的歌都還在，過一會兒再試。
      </Empty>
    );
  } else if (data && !data.length) {
    body = (
      <Empty
        icon={ListMusic}
        title='還沒有歌單'
        acts={
          <>
            <Btn kind='p' href='/music/rankings'>
              去排行榜找歌
            </Btn>
            <Btn icon={Plus} onClick={() => setMaking(true)}>
              新增歌單
            </Btn>
          </>
        }
      >
        聽到喜歡的歌，按「更多」再按「收藏到歌單」，就會出現在這裡。
      </Empty>
    );
  } else {
    body = (
      <div className='ui-mu-my'>
        <div className='ui-mu-my-l'>
          <div className='ui-sec-h'>
            <h2>我的歌單</h2>
            <Btn icon={Plus} onClick={() => setMaking(true)}>
              新增歌單
            </Btn>
          </div>
          {data ? (
            <List>
              {data.map((playlist) => (
                <Li
                  key={playlist.id}
                  className={playlist === picked ? 'ui-mu-sel' : undefined}
                  aria-current={playlist === picked || undefined}
                  thumb={<Sleeve src={playlist.cover} />}
                  name={playlist.name}
                  sub={<Count playlist={playlist} />}
                  href={`${PATH}?id=${encodeURIComponent(playlist.id)}`}
                />
              ))}
            </List>
          ) : (
            <SongSkel count={4} />
          )}
        </div>
        <div className='ui-mu-my-r'>
          {picked ? (
            <Mine
              key={picked.id}
              playlist={picked}
              onGone={() => leave(picked)}
            />
          ) : data ? (
            id && (
              <Empty
                icon={ListMusic}
                title='找不到這個歌單'
                acts={
                  <Btn kind='p' href={PATH}>
                    看我的歌單
                  </Btn>
                }
              >
                可能已經刪掉了。
              </Empty>
            )
          ) : (
            <SongSkel count={6} />
          )}
        </div>
      </div>
    );
  }

  return (
    <MusicPage
      tab='my'
      title={id ? '我的歌單' : undefined}
      back={id ? PATH : undefined}
      sub={!!id}
    >
      {body}
      {making && <NewPlaylist onClose={() => setMaking(false)} />}
    </MusicPage>
  );
}
