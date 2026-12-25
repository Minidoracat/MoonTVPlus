'use client';

import clsx from 'clsx';
import { Check, RotateCw, SearchX } from 'lucide-react';
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { getInterfaceConverter } from '@/lib/opencc-client';
import { getTMDBImageUrl } from '@/lib/tmdb-image-base';
import { type TitleFix, saveTitleFix } from '@/hooks/useTitleFix';

import { getJson, parseTmdbSearchInfo } from '@/components/detail/load';
import { type Season, seasonText } from '@/components/detail/season';
import { isTraditionalChineseEnabled } from '@/components/TraditionalChineseProvider';
import {
  Area,
  Btn,
  Chip,
  Empty,
  Field,
  Fold,
  Note,
  Pic,
  SearchBox,
  Sheet,
  Skel,
  Tabs,
  toast,
} from '@/components/ui';

interface TMDBResult {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  release_date?: string;
  first_air_date?: string;
  overview: string;
  vote_average: number;
  media_type: 'movie' | 'tv';
}

interface CorrectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  videoKey: string;
  /** 還沒有來源、播放時照片名去找的片，換了就改找換過的那部 */
  byTitle?: boolean;
  currentTitle: string;
  currentVideo?: {
    tmdbId?: number;
    doubanId?: string;
    poster?: string;
    releaseDate?: string;
    overview?: string;
    voteAverage?: number;
    mediaType?: 'movie' | 'tv';
    seasonNumber?: number;
    seasonName?: string;
  };
  onCorrect: () => void;
  /** openlist 改的是整個站，其他的只存在這台裝置 */
  source?: string;
}

/** 輸入框裡的字，全站的繁簡轉換不會動，要自己先轉好 */
const loadConverter = async () =>
  (await getInterfaceConverter(
    isTraditionalChineseEnabled() ? 'traditional' : 'simplified'
  )) ?? ((text: string) => text);

const TYPE_ITEMS: { value: 'tv' | 'movie'; label: string }[] = [
  { value: 'tv', label: '劇集' },
  { value: 'movie', label: '電影' },
];

function Finder({
  title,
  wantedSeason,
  busy,
  sub,
  onClose,
  onManual,
  onSave,
}: {
  title: string;
  wantedSeason?: number;
  busy: boolean;
  sub: ReactNode;
  onClose: () => void;
  onManual: () => void;
  onSave: (fix: TitleFix) => void;
}) {
  const [start] = useState(() => parseTmdbSearchInfo({ title }));
  const [query, setQuery] = useState(start.searchTitle);
  const [results, setResults] = useState<TMDBResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState({ query: start.searchTitle });
  const [picked, setPicked] = useState<TMDBResult | null>(null);
  /** 記著是哪一部的，改選別部時舊的馬上不算數 */
  const [found, setFound] = useState<{ of: TMDBResult; list: Season[] }>();
  const [seasonFailed, setSeasonFailed] = useState(false);
  const [seasonRound, setSeasonRound] = useState(0);
  const [chosen, setChosen] = useState<Season>();
  const name = useId();

  useEffect(() => {
    void loadConverter().then((convert) =>
      setQuery((now) => (now === start.searchTitle ? convert(now) : now))
    );
  }, [start]);

  useEffect(() => {
    let stopped = false;
    setResults(null);
    setFailed(false);
    setPicked(null);
    getJson(`/api/tmdb/search?query=${encodeURIComponent(asked.query)}`).then(
      (data) => !stopped && setResults(data.results ?? []),
      () => !stopped && setFailed(true)
    );
    return () => {
      stopped = true;
    };
  }, [asked]);

  useEffect(() => {
    let stopped = false;
    setFound(undefined);
    setSeasonFailed(false);
    setChosen(undefined);
    if (picked?.media_type !== 'tv') return undefined;
    getJson(`/api/tmdb/seasons?tvId=${picked.id}`).then(
      ({ seasons: list = [] }: { seasons?: Season[] }) => {
        if (stopped) return;
        const wanted = wantedSeason ?? start.season ?? 1;
        setFound({ of: picked, list });
        setChosen(
          list.find((item) => item.season_number === wanted) ?? list[0]
        );
      },
      () => !stopped && setSeasonFailed(true)
    );
    return () => {
      stopped = true;
    };
  }, [picked, start, wantedSeason, seasonRound]);
  const seasons = found && found.of === picked ? found.list : null;
  const season = seasons?.find((item) => item === chosen);
  const waiting = picked?.media_type === 'tv' && !seasons;

  const save = () => {
    if (!picked || waiting) return;
    let finalTitle = picked.title || picked.name || '';
    if (season && season.season_number > 1) finalTitle += ` ${season.name}`;
    onSave({
      tmdbId: picked.id,
      title: finalTitle,
      posterPath: season?.poster_path || picked.poster_path,
      releaseDate:
        season?.air_date || picked.release_date || picked.first_air_date,
      overview: season?.overview || picked.overview,
      voteAverage: picked.vote_average,
      mediaType: picked.media_type,
      ...(season && {
        seasonNumber: season.season_number,
        seasonName: season.name,
      }),
    });
  };

  let list;
  if (failed) {
    list = (
      <Note
        kind='bad'
        title='現在找不了'
        acts={
          <Btn
            sm
            icon={RotateCw}
            onClick={() => setAsked({ query: asked.query })}
          >
            再試一次
          </Btn>
        }
      >
        TMDB 現在連不上，過一下再試，或是先自己填。
      </Note>
    );
  } else if (!results) {
    list = <Skel rail count={5} />;
  } else if (!results.length) {
    list = (
      <Empty icon={SearchX} title={`找不到「${asked.query}」`}>
        換個名字找找看，例如只打前面幾個字，或是用原文片名。
      </Empty>
    );
  } else {
    list = (
      <div className='ui-list' role='radiogroup' aria-label='找到的片'>
        {results.map((item) => {
          const on = item === picked;
          const year = (item.release_date || item.first_air_date)?.slice(0, 4);
          return (
            <label
              key={`${item.media_type}${item.id}`}
              className={clsx('ui-li ui-opt', on && 'ui-on')}
            >
              <input
                type='radio'
                className='ui-vh'
                name={name}
                checked={on}
                onChange={() => setPicked(item)}
              />
              <span className='ui-fa-pk'>
                <Pic
                  kind='p'
                  src={
                    item.poster_path
                      ? getTMDBImageUrl(item.poster_path, 'w185')
                      : undefined
                  }
                />
              </span>
              <span className='ui-li-t'>
                <b>{item.title || item.name}</b>
                <small className='ui-num'>
                  {[
                    item.media_type === 'tv' ? '劇集' : '電影',
                    year,
                    item.vote_average
                      ? `${item.vote_average.toFixed(1)} 分`
                      : '沒有評分',
                  ]
                    .filter(Boolean)
                    .join('　')}
                </small>
              </span>
              <span className='ui-rd-o'>
                {on && <Check className='ui-ic' aria-hidden />}
              </span>
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title='換成正確的片'
      sub={sub}
      foot={
        <>
          <Btn onClick={onClose}>取消</Btn>
          <Btn
            kind='p'
            busy={busy}
            disabled={!picked || waiting}
            onClick={save}
          >
            換成這一部
          </Btn>
        </>
      }
    >
      <div className='ui-fa-fd'>
        <SearchBox
          value={query}
          onChange={setQuery}
          onSubmit={(text) => setAsked({ query: text })}
          placeholder='片名'
        />
        <div aria-live='polite'>{list}</div>
        {waiting &&
          (seasonFailed ? (
            <Note
              kind='bad'
              title='拿不到這部劇有哪幾季'
              acts={
                <Btn
                  sm
                  icon={RotateCw}
                  onClick={() => setSeasonRound((count) => count + 1)}
                >
                  再試一次
                </Btn>
              }
            >
              TMDB 現在連不上，過一下再試。
            </Note>
          ) : (
            <p className='ui-dim' role='status'>
              正在看這部劇有哪幾季
            </p>
          ))}
        {seasons && seasons.length > 1 && (
          <div>
            <h3 className='ui-fa-gt'>第幾季</h3>
            <div className='ui-row' role='group' aria-label='第幾季'>
              {seasons.map((item) => (
                <Chip
                  key={item.season_number}
                  on={item === season}
                  onClick={() => setChosen(item)}
                >
                  <span className='ui-num'>{seasonText(item)}</span>
                </Chip>
              ))}
            </div>
          </div>
        )}
        <p className='ui-dim'>
          都不是？
          <Btn kind='q' onClick={onManual}>
            自己填
          </Btn>
        </p>
      </div>
    </Sheet>
  );
}

function Manual({
  title,
  video = {},
  site,
  busy,
  sub,
  onClose,
  onBack,
  onSave,
}: {
  title: string;
  video?: CorrectDialogProps['currentVideo'];
  site: boolean;
  busy: boolean;
  sub: ReactNode;
  onClose: () => void;
  onBack: () => void;
  onSave: (fix: TitleFix) => void;
}) {
  // 這台裝置有編號就照編號拿資料，要先攤開讓人看到，不然改了簡介不會變
  const linked = !site && !!(video.tmdbId || video.doubanId);
  // 按鈕在表單外面，借裡面這顆送出，瀏覽器才會檢查每一格
  const send = useRef<HTMLButtonElement>(null);
  const [mediaType, setMediaType] = useState(video.mediaType ?? 'movie');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name) ?? '').trim();
    const season = mediaType === 'tv' && Number(text('seasonNumber'));
    onSave({
      title: text('title'),
      posterPath: text('posterPath') || null,
      releaseDate: text('releaseDate'),
      overview: text('overview'),
      voteAverage: Number(text('voteAverage')),
      mediaType,
      ...(text('tmdbId') && { tmdbId: Number(text('tmdbId')) }),
      ...(text('doubanId') && { doubanId: text('doubanId') }),
      ...(season && {
        seasonNumber: season,
        seasonName: text('seasonName') || `第 ${season} 季`,
      }),
    });
  };

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title='自己填影片資料'
      sub={sub}
      foot={
        <>
          <Btn onClick={onBack}>回去找片</Btn>
          <Btn kind='p' busy={busy} onClick={() => send.current?.click()}>
            儲存
          </Btn>
        </>
      }
    >
      <form className='ui-fa-form' onSubmit={submit}>
        <button ref={send} type='submit' hidden />
        <Field
          name='title'
          label='片名（一定要填）'
          defaultValue={title}
          required
          pattern='.*\S.*'
          title='片名不能空白'
        />
        <div className='ui-fd'>
          <span className='ui-fd-l'>這是</span>
          <Tabs
            seg
            label='這是'
            items={TYPE_ITEMS}
            value={mediaType}
            onChange={setMediaType}
          />
        </div>
        {mediaType === 'tv' && (
          <>
            <Field
              name='seasonNumber'
              label='第幾季'
              type='number'
              inputMode='numeric'
              min={1}
              defaultValue={video.seasonNumber}
            />
            <Field
              name='seasonName'
              label='這一季的名稱'
              placeholder='例如：第一季'
              defaultValue={video.seasonName}
            />
          </>
        )}
        <Field
          name='releaseDate'
          label={mediaType === 'tv' ? '首播日期' : '上映日期'}
          type='date'
          defaultValue={video.releaseDate?.match(/^\d{4}-\d{2}-\d{2}/)?.[0]}
        />
        <Field
          name='voteAverage'
          label='評分，0 到 10'
          type='number'
          inputMode='decimal'
          min={0}
          max={10}
          step='any'
          defaultValue={video.voteAverage || undefined}
        />
        <Field
          name='posterPath'
          label='海報圖片網址'
          placeholder='https://example.com/poster.jpg'
          defaultValue={video.poster}
        />
        <div className='ui-fa-ta'>
          <Area
            name='overview'
            label='簡介'
            rows={4}
            defaultValue={video.overview}
          />
        </div>
        <Fold
          title='填編號，讓資料自動更新'
          sub={
            linked
              ? '有編號時，日期、評分和簡介照資料站的。要用自己填的，把編號清掉'
              : '知道編號才需要填'
          }
          open={linked}
        >
          <div className='ui-fa-form'>
            <Field
              name='tmdbId'
              label='TMDB 編號'
              type='number'
              inputMode='numeric'
              placeholder='例如：120034'
              defaultValue={video.tmdbId}
            />
            <Field
              name='doubanId'
              label='豆瓣編號'
              type='number'
              inputMode='numeric'
              placeholder='例如：35120034'
              defaultValue={video.doubanId}
            />
          </div>
        </Fold>
      </form>
    </Sheet>
  );
}

/** 換成正確的片：找到對的那一部來換，都不是就自己填 */
export default function CorrectDialog({
  isOpen,
  onClose,
  videoKey,
  byTitle,
  currentTitle,
  currentVideo,
  onCorrect,
  source = 'openlist',
}: CorrectDialogProps) {
  /** 自己填的表單一打開先放的內容 */
  const [manual, setManual] = useState<Pick<
    CorrectDialogProps,
    'currentTitle' | 'currentVideo'
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const site = source === 'openlist';

  useEffect(() => {
    if (!isOpen) setManual(null);
  }, [isOpen]);
  if (!isOpen) return null;

  const openManual = async () => {
    const convert = await loadConverter();
    setManual({
      currentTitle: convert(currentTitle),
      currentVideo: {
        ...currentVideo,
        seasonNumber:
          currentVideo?.seasonNumber ??
          parseTmdbSearchInfo({ title: currentTitle }).season,
        seasonName: convert(currentVideo?.seasonName ?? ''),
        overview: convert(currentVideo?.overview ?? ''),
      },
    });
  };

  const save = async (fix: TitleFix) => {
    setBusy(true);
    try {
      if (site) {
        const response = await fetch('/api/openlist/correct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: videoKey, ...fix }),
        });
        if (!response.ok) throw new Error('換片沒有存到');
      } else {
        saveTitleFix(videoKey, fix);
      }
    } catch {
      toast('沒有存到，請再按一次', { bad: true });
      return;
    } finally {
      setBusy(false);
    }
    toast(site ? '換好了，全站看到的都是新的' : '換好了，這台裝置會看到新的');
    onCorrect();
    onClose();
  };

  const common = {
    busy,
    onClose,
    onSave: save,
    sub: `只改${site ? '全站' : '這台裝置'}看到的簡介、海報和集數名稱，${
      byTitle ? '播放也會改找換過的這部' : '影片不會變'
    }`,
  };
  return manual ? (
    <Manual
      {...common}
      title={manual.currentTitle}
      video={manual.currentVideo}
      site={site}
      onBack={() => setManual(null)}
    />
  ) : (
    <Finder
      {...common}
      title={currentTitle}
      wantedSeason={currentVideo?.seasonNumber}
      onManual={openManual}
    />
  );
}
