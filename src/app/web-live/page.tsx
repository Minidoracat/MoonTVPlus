/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import clsx from 'clsx';
import {
  ChevronRight,
  Ellipsis,
  Globe,
  PanelRightOpen,
  RadioTower,
  RefreshCw,
  Users,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import '@/styles/ui/play.css';

import {
  isIOSStandaloneWebApp,
  supportsProgrammaticPictureInPicture,
} from '@/lib/ios-pwa';
import { useWebLiveSync } from '@/hooks/useWebLiveSync';

import PageLayout from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import {
  Act,
  Btn,
  Chip,
  Empty,
  List,
  Note,
  ScrollRow,
  Sec,
  Skel,
  Tabs,
} from '@/components/ui';
import { roomHref, unreadText } from '@/components/watch-room/room';
import { RoomChat, RoomPeople, RoomTools } from '@/components/watch-room/RoomParts';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import {
  type Panel,
  type Stage,
  LiveError,
  LiveFrame,
  LiveLoading,
  LiveMore,
  Off,
  PlayerWait,
} from '@/app/live/shared';

import {
  type Room,
  type RoomInfo,
  fetchRoom,
  findRoom,
  isOff,
  knownRoom,
  people,
  platformName,
  RoomCard,
  RoomRow,
  roomUrl,
} from './rooms';

let Artplayer: any = null;
let Hls: any = null;
let flvjs: any = null;

/** 沒有畫面的原因：還沒開播、連不上、播放器沒有載入 */
type Trouble = '' | 'idle' | 'off' | 'player';

export default function WebLivePage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const artRef = useRef<HTMLDivElement | null>(null);
  const artPlayerRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<Stage>('loading');
  const [failed, setFailed] = useState<'' | 'off' | 'denied'>('');
  const [sources, setSources] = useState<Room[]>([]);
  const [currentSource, setCurrentSource] = useState<Room | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [originalVideoUrl, setOriginalVideoUrl] = useState('');
  const [streamInfo, setStreamInfo] = useState<RoomInfo | null>(null);
  const [activeTab, setActiveTab] = useState<'chat' | 'rooms'>('chat');
  const [isChannelListCollapsed, setIsChannelListCollapsed] = useState(false);
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>('');
  const [panel, setPanel] = useState<Panel>('');
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [isWebLiveEnabled, setIsWebLiveEnabled] = useState<boolean | null>(null);
  const [librariesLoaded, setLibrariesLoaded] = useState(false);
  const askRef = useRef(0); // 连点几个房间时，只认最后一次的回应
  // 房主換到哪一間；房間清單、播放器還沒載好就先記著
  const ownerRoomRef = useRef<Pick<Room, 'platform' | 'roomId'> | null>(null);
  // 清單讀好了才算；一間都沒加也算讀好，貼網址來的還是能看
  const ready = loadingStage === 'ready' && librariesLoaded;

  // 观影室同步功能
  const webLiveSync = useWebLiveSync({
    currentSourceKey: currentSource?.key || '',
    currentSourceName: currentSource?.name || '',
    currentSourcePlatform: currentSource?.platform || '',
    currentSourceRoomId: currentSource?.roomId || '',
    onSourceChange: (_sourceKey, platform, roomId) => {
      // 房员接收到直播源切换指令
      ownerRoomRef.current = { platform, roomId };
      if (ready) followOwner();
    },
  });

  /** 跟到房主那一間，有換才回 true */
  const followOwner = () => {
    const owner = ownerRoomRef.current;
    const source = owner && findRoom(sources, owner.platform, owner.roomId);
    ownerRoomRef.current = null;
    // 房主会重复广播同一间，已经在看就不重新加载
    if (!source || source.key === currentSource?.key) return false;
    handleSourceClick(source);
    return true;
  };

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);

    if (typeof window !== 'undefined') {
      // 异步加载所有必需的库
      Promise.all([
        import('artplayer').then(mod => { Artplayer = mod.default; }),
        import('hls.js').then(mod => { Hls = mod.default; }),
        import('flv.js').then(mod => { flvjs = mod.default; })
      ]).then(() => {
        setLibrariesLoaded(true);
      }).catch((err) => {
        console.error('播放器沒有載入:', err);
        setTrouble('player');
      });

      // 检查网络直播功能是否启用
      const runtimeConfig = (window as any).RUNTIME_CONFIG;
      const enabled = runtimeConfig?.WEB_LIVE_ENABLED ?? false;
      setIsWebLiveEnabled(enabled);

      if (enabled) {
        fetchSources();
      } else {
        setLoading(false);
      }
    }

    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const fetchSources = async () => {
    try {
      setLoading(true);
      setFailed('');
      setLoadingStage('loading');
      const res = await fetch('/api/web-live/sources');
      if (res.ok) {
        setLoadingStage('fetching');
        const data = await res.json();
        setSources(data);
        setLoadingStage('ready');
        await new Promise(resolve => setTimeout(resolve, 500));
      } else {
        setFailed(res.status === 403 ? 'denied' : 'off');
      }
    } catch (err) {
      console.error('获取直播源失败:', err);
      setFailed('off');
    } finally {
      setLoading(false);
    }
  };

  // 当 sources 加载完成后，检查 URL 参数并自动加载对应的频道
  useEffect(() => {
    if (!ready) return; // 等待清单和库加载完成
    if (followOwner()) return; // 載入時房主已經換房，網址上那間不用看了

    // 直接从 searchParams 读取，而不是从 useState
    const needLoadPlatform = searchParams.get('platform');
    const needLoadRoomId = searchParams.get('roomId');

    if (!needLoadPlatform || !needLoadRoomId) {
      if (currentSource) leaveRoom(); // 按了返回
      return;
    }

    // 检查是否已经加载了这个频道
    if (currentSource?.platform === needLoadPlatform && currentSource?.roomId === needLoadRoomId) {
      return;
    }

    // 查找匹配的 source
    const foundSource = findRoom(sources, needLoadPlatform, needLoadRoomId);
    if (foundSource) {
      handleSourceClick(foundSource);
    } else if (currentSource) {
      leaveRoom();
    }
  }, [sources, ready, searchParams]);

  // 画面断了：收掉播放器，换成说明和「再試一次」
  const failPlay = () => {
    setTrouble('off');
    setVideoUrl('');
    setIsVideoLoading(false);
  };

  function m3u8Loader(video: HTMLVideoElement, url: string) {
    if (!Hls) return;
    const hls = new Hls({ debug: false, enableWorker: true, lowLatencyMode: true });
    hls.loadSource(url);
    hls.attachMedia(video);
    (video as any).hls = hls;
    hls.on(Hls.Events.ERROR, (_event: string, data: any) => {
      if (!data.fatal) return;
      console.error('HLS.js error:', data.type, data.details);
      failPlay();
    });
  }

  function flvLoader(video: HTMLVideoElement, url: string) {
    if (!flvjs) return;
    const flvPlayer = flvjs.createPlayer({ type: 'flv', url, isLive: true });
    flvPlayer.attachMediaElement(video);
    flvPlayer.on(flvjs.Events.ERROR, (errorType: string, errorDetail: string) => {
      console.error('FLV.js error:', errorType, errorDetail);
      failPlay();
    });
    flvPlayer.load();
    (video as any).flv = flvPlayer;
  }

  // 清理播放器资源的统一函数
  const cleanupPlayer = () => {
    if (artPlayerRef.current) {
      try {
        // 先暂停播放
        if (artPlayerRef.current.video) {
          artPlayerRef.current.video.pause();
          artPlayerRef.current.video.src = '';
          artPlayerRef.current.video.load();
        }

        // 销毁 HLS 实例
        if (artPlayerRef.current.video && artPlayerRef.current.video.hls) {
          artPlayerRef.current.video.hls.destroy();
          artPlayerRef.current.video.hls = null;
        }

        // 销毁 FLV 实例
        if (artPlayerRef.current.video && (artPlayerRef.current.video as any).flv) {
          try {
            if ((artPlayerRef.current.video as any).flv.unload) {
              (artPlayerRef.current.video as any).flv.unload();
            }
            (artPlayerRef.current.video as any).flv.destroy();
            (artPlayerRef.current.video as any).flv = null;
          } catch (flvError) {
            console.warn('FLV实例销毁时出错:', flvError);
            (artPlayerRef.current.video as any).flv = null;
          }
        }

        // 移除所有事件监听器
        artPlayerRef.current.off('ready');
        artPlayerRef.current.off('error');

        // 销毁 ArtPlayer 实例
        artPlayerRef.current.destroy();
        artPlayerRef.current = null;
      } catch (err) {
        console.warn('清理播放器资源时出错:', err);
        artPlayerRef.current = null;
      }
    }
  };

  useEffect(() => {
    if (!Artplayer || !Hls || !flvjs || !videoUrl || !artRef.current) return;

    // 销毁旧的播放器实例
    cleanupPlayer();

    const isIOSStandalonePWA = isIOSStandaloneWebApp();
    const supportsProgrammaticPiP = supportsProgrammaticPictureInPicture();

    artRef.current.dataset.iosPwaPipUnsupported = isIOSStandalonePWA ? 'true' : 'false';

    artPlayerRef.current = new Artplayer({
      container: artRef.current,
      url: videoUrl,
      isLive: true,
      autoplay: true,
      pip: supportsProgrammaticPiP,
      fullscreen: true,
      fullscreenWeb: true,
      playsInline: true,
      airplay: true,
      moreVideoAttr: {
        playsInline: true,
        'webkit-playsinline': 'true',
        preload: 'metadata',
        disablePictureInPicture: !supportsProgrammaticPiP,
      } as Partial<HTMLVideoElement> & Record<'webkit-playsinline', string>,
      customType: {
        m3u8: m3u8Loader,
        flv: flvLoader
      },
      icons: { loading: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 100 100"><circle cx="50" cy="50" fill="none" stroke="currentColor" stroke-width="4" r="35" stroke-dasharray="164.93361431346415 56.97787143782138"><animateTransform attributeName="transform" type="rotate" repeatCount="indefinite" dur="1s" values="0 50 50;360 50 50" keyTimes="0;1"/></circle></svg>' }
    });
    artPlayerRef.current.on('video:loadedmetadata', () => setIsVideoLoading(false));
    artPlayerRef.current.on('error', failPlay);

    return () => {
      cleanupPlayer();
    };
  }, [videoUrl]);

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      askRef.current += 1; // 還在等的回應都不要了
      cleanupPlayer();
    };
  }, []);

  // 页面卸载前清理
  useEffect(() => {
    const handleBeforeUnload = () => {
      cleanupPlayer();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      cleanupPlayer();
    };
  }, []);

  const leaveRoom = () => {
    askRef.current += 1;
    cleanupPlayer();
    setCurrentSource(null);
    setVideoUrl('');
    setTrouble('');
    setPanel('');
  };

  const handleSourceClick = async (source: Room) => {
    // 立即清理旧的播放器
    cleanupPlayer();
    const ask = (askRef.current += 1);

    setCurrentSource(source);
    setVideoUrl(''); // 同一间再试一次，网址没变也要重建播放器
    setOriginalVideoUrl('');
    setIsVideoLoading(true);
    setTrouble('');
    setStreamInfo(null);

    // 更新 URL 参数。按卡片进来的网址已经是这一间，不用再换
    if (
      searchParams.get('platform') !== source.platform ||
      searchParams.get('roomId') !== source.roomId
    ) {
      const newSearchParams = new URLSearchParams(searchParams.toString());
      newSearchParams.set('platform', source.platform);
      newSearchParams.set('roomId', source.roomId);
      router.replace(`/web-live?${newSearchParams.toString()}`);
    }

    try {
      const data = await fetchRoom(source);
      if (ask !== askRef.current) return;

      // 等待 DOM 渲染完成后再设置 videoUrl
      const waitForDom = () => {
        if (ask !== askRef.current) return;
        if (artRef.current) {
          setVideoUrl(data.url);
          setOriginalVideoUrl(data.originalUrl || data.url);
        } else {
          requestAnimationFrame(waitForDom);
        }
      };

      // 使用 requestAnimationFrame 等待下一帧
      requestAnimationFrame(waitForDom);
      setStreamInfo(data);
    } catch (err) {
      if (ask !== askRef.current) return;
      console.error('获取直播流失败:', err);
      setTrouble(isOff(err) ? 'idle' : 'off');
      setIsVideoLoading(false);
    }
  };

  const { features } = useSite();
  const watchRoom = useWatchRoomContextSafe();

  const watchLive = features.live && (
    <Btn kind='p' href='/live'>
      看電視直播
    </Btn>
  );

  // 如果功能未启用，显示提示
  if (isWebLiveEnabled === false) {
    return (
      <LiveFrame value='webLive'>
        <Empty
          icon={RadioTower}
          title='網路直播沒有開'
          acts={
            <>
              {watchLive}
              {features.admin && <Btn href='/admin?s=weblive'>到後台打開</Btn>}
            </>
          }
        >
          {features.admin
            ? '在後台打開網路直播，加好房間就能看。'
            : '要看的話，請站長在後台打開。'}
        </Empty>
      </LiveFrame>
    );
  }

  if (loading) {
    return (
      <LiveFrame value='webLive'>
        <LiveLoading stage={loadingStage} message='正在讀取直播房間'>
          <div className='ui-pb-gd'>
            <Skel kind='b' count={8} />
          </div>
        </LiveLoading>
      </LiveFrame>
    );
  }

  if (failed) {
    return (
      <LiveFrame value='webLive'>
        <LiveError
          stage={loadingStage}
          title={
            failed === 'denied' ? '你的帳號不能看網路直播' : '讀不到直播房間'
          }
          acts={
            failed === 'denied' ? (
              watchLive
            ) : (
              <Btn kind='p' icon={RefreshCw} onClick={fetchSources}>
                重新整理
              </Btn>
            )
          }
        >
          {failed === 'denied'
            ? '要看的話，請站長幫你打開。'
            : '檢查網路後重新整理。一直這樣，請告訴站長。'}
        </LiveError>
      </LiveFrame>
    );
  }

  const platform = searchParams.get('platform');
  const roomId = searchParams.get('roomId');
  // 網址寫了哪一間就先擺好那一間，不要先閃一下清單
  const room =
    currentSource ??
    (platform && roomId ? findRoom(sources, platform, roomId) : undefined);
  const locked = webLiveSync.shouldDisableControls;

  if (!room) {
    const platforms = Array.from(new Set(sources.map((s) => s.platform)));
    return (
      <LiveFrame value='webLive'>
        {!sources.length ? (
          <Empty
            icon={RadioTower}
            title='還沒有可以看的房間'
            acts={
              <>
                {watchLive}
                {features.admin && (
                  <Btn href='/admin?s=weblive'>到後台加房間</Btn>
                )}
              </>
            }
          >
            站長在後台加好房間，這裡就會出現。{watchLive && '你可以先看電視直播。'}
          </Empty>
        ) : (
          <>
            {platform && roomId && (
              <Note title='找不到這個房間'>
                站長可能已經拿掉了，先看看其他房間。
              </Note>
            )}
            {locked && <Note title='觀影室裡由房主選房間'>房主換到哪一間，你這裡就跟著換。</Note>}
            <ScrollRow
              className='ui-pb-pf'
              role='group'
              aria-label='選平台'
            >
              <Chip
                on={!selectedPlatform}
                count={sources.length}
                onClick={() => setSelectedPlatform(null)}
              >
                全部平台
              </Chip>
              {platforms.map((name) => (
                <Chip
                  key={name}
                  on={selectedPlatform === name}
                  count={sources.filter((s) => s.platform === name).length}
                  onClick={() => setSelectedPlatform(name)}
                >
                  {platformName(name)}
                </Chip>
              ))}
            </ScrollRow>
            <div className='ui-grid ui-pb-rooms'>
              {sources
                .filter((s) => !selectedPlatform || s.platform === selectedPlatform)
                .map((s) => (
                  <RoomCard key={s.key} room={s} disabled={locked} />
                ))}
            </div>
          </>
        )}
      </LiveFrame>
    );
  }

  const info = streamInfo ?? knownRoom(room);
  const title = info?.title || room.name;
  const who = info?.name || room.name;
  const others = sources.filter((s) => s.key !== room.key);
  const { isInRoom } = webLiveSync;
  const tab = isInRoom ? activeTab : 'rooms';
  const unread = watchRoom?.unread ?? 0;
  const webUrl = isInRoom ? undefined : roomUrl(room);
  const about = (
    <>
      {platformName(room.platform)}
      {info?.online !== undefined && (
        <>
          {'　'}
          <span className='ui-num'>{people(info.online)}</span> 人在看
        </>
      )}
    </>
  );

  let off: ReactNode;
  if (trouble === 'player') {
    off = (
      <Off
        title='播放器沒有載入'
        acts={
          <Btn
            kind='p'
            icon={RefreshCw}
            onClick={() => window.location.reload()}
          >
            重新整理
          </Btn>
        }
      >
        檢查網路後重新整理。
      </Off>
    );
  } else if (trouble) {
    off = (
      <Off
        icon={trouble === 'idle' ? RadioTower : undefined}
        title={trouble === 'idle' ? `${who}還沒開播` : `${who}現在看不到`}
        acts={
          <>
            {others.length > 0 && !locked && (
              <Btn kind='p' href='/web-live'>
                看其他房間
              </Btn>
            )}
            <Btn onClick={() => handleSourceClick(room)}>再試一次</Btn>
            {trouble === 'off' && webUrl && (
              <Btn icon={Globe} href={webUrl} newTab>
                到原本的網頁看
              </Btn>
            )}
          </>
        }
      >
        {trouble === 'idle'
          ? '開播後再回來看，也可以先看其他房間。'
          : '現在讀不到畫面。等一下再試，也可以先看其他房間。'}
      </Off>
    );
  }

  return (
    <PageLayout
      wide
      active='live'
      title={who}
      sub={about}
      back='/web-live'
      zone={null}
      className='ui-pb-w ui-pb-lv ui-v-play'
    >
      <div className={clsx('ui-play', isChannelListCollapsed && 'ui-pb-fold')}>
        <div className='ui-play-v'>
          {/* 說明蓋上來時只藏不拆，播放器才不會重建 */}
          <div className='ui-pl' hidden={Boolean(off)}>
            <div
              ref={artRef}
              data-art-mobile-fullscreen-web='true'
              className='ui-pb-art'
            />
            {(isVideoLoading || !currentSource) && <PlayerWait />}
          </div>
          {off}
        </div>
        <div className='ui-play-i ui-pb-i'>
          <div className='ui-pb-t'>
            <h2 className='ui-only-d'>{title}</h2>
            <p>
              <b className='ui-only-m'>{title}</b>
              <span className='ui-only-d ui-dim'>
                {who !== title && who + '　'}
                {about}
              </span>
            </p>
          </div>
          <div className='ui-row ui-pb-bt'>
            {isChannelListCollapsed && (
              <span className='ui-only-d'>
                <Btn
                  icon={PanelRightOpen}
                  onClick={() => setIsChannelListCollapsed(false)}
                >
                  打開{isInRoom ? '聊天' : '房間清單'}
                </Btn>
              </span>
            )}
            <Btn icon={Ellipsis} onClick={() => setPanel('more')}>
              更多
            </Btn>
          </div>
          {isInRoom && <RoomTools />}
        </div>
        <div className='ui-play-p'>
          {isInRoom ? (
            <Tabs
              label='直播面板'
              value={tab}
              onChange={setActiveTab}
              items={[
                {
                  value: 'chat',
                  label:
                    unread && tab !== 'chat' ? (
                      <>
                        聊天 <b className='ui-num'>{unreadText(unread)}</b>
                      </>
                    ) : (
                      '聊天'
                    ),
                },
                { value: 'rooms', label: '其他房間' },
              ]}
            />
          ) : (
            <h2 className='ui-pb-one'>其他房間</h2>
          )}
          <div className='ui-play-b'>
            {tab === 'chat' && watchRoom?.currentRoom && (
              <>
                <Act
                  className='ui-pb-room'
                  href={roomHref(watchRoom.currentRoom, watchRoom.isOwner)}
                >
                  <Users className='ui-ic' aria-hidden />
                  <span>
                    和「{watchRoom.currentRoom.name}」的{' '}
                    <span className='ui-num'>{watchRoom.members.length}</span>{' '}
                    個人一起看
                  </span>
                  <ChevronRight className='ui-ic' aria-hidden />
                </Act>
                <RoomPeople />
                <RoomChat />
              </>
            )}
            {tab === 'rooms' && (
              <>
                {locked && (
                  <p className='ui-pb-none'>觀影室裡由房主選房間。</p>
                )}
                {others.length ? (
                  <List className='ui-pb-rl'>
                    {others.map((s) => (
                      <RoomRow key={s.key} room={s} disabled={locked} />
                    ))}
                  </List>
                ) : (
                  <p className='ui-pb-none'>目前只有這一間房間。</p>
                )}
              </>
            )}
          </div>
        </div>
        {/* 右邊已經列出其他房間時，下面就不再列一次 */}
        {others.length > 0 && (tab === 'chat' || isChannelListCollapsed) && (
          <div className='ui-only-d ui-pb-below'>
            <Sec title='其他房間' more='/web-live'>
              <div className='ui-grid ui-pb-rooms'>
                {others.slice(0, 4).map((s) => (
                  <RoomCard key={s.key} room={s} disabled={locked} />
                ))}
              </div>
            </Sec>
          </div>
        )}
      </div>
      <LiveMore
        panel={panel}
        onPanel={setPanel}
        name={title}
        // 觀影室裡由房主控制，不給各自跳出去開
        url={isInRoom ? undefined : originalVideoUrl}
        webUrl={webUrl}
        video={() => artPlayerRef.current?.video}
        folded={isChannelListCollapsed}
        foldName={isInRoom ? '聊天' : '房間清單'}
        onFold={() => {
          setIsChannelListCollapsed(!isChannelListCollapsed);
          setPanel('');
        }}
      />
    </PageLayout>
  );
}
