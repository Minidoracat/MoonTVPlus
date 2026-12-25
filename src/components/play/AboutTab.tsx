import { ExternalLink, Info, RefreshCw } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { getTMDBImageUrl } from '@/lib/tmdb-image-base';

import { Btn, Kv, Person, Pic, Rail, Sec, Skel } from '@/components/ui';

interface Cast {
  name: string;
  role?: string;
  photo?: string;
}

const readJson = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
};

/** 演員和劇照。打開「介紹」才去拿；TMDB 沒有演員時用豆瓣給的名字 */
function People({ tmdbId, names }: { tmdbId: string | null; names: string[] }) {
  const [cast, setCast] = useState<Cast[] | null>(null);
  const [stills, setStills] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setCast(null);
    setStills([]);
    setFailed(false);
    // 存成「tv:123」，前面是影片種類
    const [type, id] = (tmdbId ?? '').split(':');
    if (!id) {
      setCast([]);
      return undefined;
    }
    let current = true;
    readJson(`/api/tmdb/credits?id=${id}&type=${type}`).then(
      (data) => {
        if (!current) return;
        setCast(
          (data.cast ?? [])
            .slice(0, 15)
            .map(
              (person: {
                name: string;
                character?: string;
                profile_path?: string;
              }) => ({
                name: person.name,
                role: person.character,
                photo: person.profile_path,
              })
            )
        );
      },
      () => {
        if (!current) return;
        setCast([]);
        setFailed(true);
      }
    );
    readJson(`/api/tmdb/images?id=${id}&type=${type}`).then(
      (data) => {
        if (!current) return;
        setStills(
          (data.list ?? [])
            .filter(
              (image: { imageType: string }) => image.imageType === 'backdrop'
            )
            .slice(0, 12)
            .map((image: { file_path: string }) => image.file_path)
        );
      },
      // 沒有劇照就不放這一段，完整的在「看完整資料」裡
      () => undefined
    );
    return () => {
      current = false;
    };
  }, [tmdbId]);
  useEffect(load, [load]);

  const people = cast?.length ? cast : cast && names.map((name) => ({ name }));
  return (
    <>
      {(!people || people.length > 0 || failed) && (
        <Sec title='演員'>
          {!people && <Skel kind='s' count={4} rail />}
          {!!people?.length && (
            <Rail>
              {people.map((person: Cast, index) => (
                <Person
                  key={index}
                  name={person.name}
                  role={person.role}
                  src={person.photo && getTMDBImageUrl(person.photo, 'w185')}
                />
              ))}
            </Rail>
          )}
          {people?.length === 0 && (
            <div className='ui-stack'>
              <p className='ui-dim' role='status'>
                現在拿不到演員資料。
              </p>
              <div>
                <Btn icon={RefreshCw} onClick={load}>
                  再拿一次
                </Btn>
              </div>
            </div>
          )}
        </Sec>
      )}
      {stills.length > 0 && (
        <Sec title='劇照'>
          <Rail>
            {stills.map((path) => (
              <Pic
                key={path}
                kind='b'
                alt=''
                src={getTMDBImageUrl(path, 'w500')}
              />
            ))}
          </Rail>
        </Sec>
      )}
    </>
  );
}

/** 右邊（手機在影片下面）「介紹」那一頁 */
export default function AboutTab({
  desc,
  rows,
  onDetail,
  doubanId,
  tmdbId,
  actors,
  children,
}: {
  desc?: string;
  rows: [string, ReactNode][];
  onDetail?: () => void;
  doubanId?: number;
  tmdbId: string | null;
  /** 豆瓣給的演員名字 */
  actors: string[];
  /** 短評、AI 評論、推薦 */
  children?: ReactNode;
}) {
  return (
    <div className='ui-pa-in'>
      {desc && <p className='ui-only-m ui-pa-desc'>{desc}</p>}
      <Kv rows={rows} />
      {(onDetail || doubanId) && (
        <div className='ui-row'>
          {onDetail && (
            <Btn icon={Info} onClick={onDetail}>
              看完整資料
            </Btn>
          )}
          {doubanId && (
            <Btn
              kind='q'
              icon={ExternalLink}
              newTab
              href={`https://movie.douban.com/subject/${doubanId}`}
            >
              到豆瓣看
            </Btn>
          )}
        </div>
      )}
      <People tmdbId={tmdbId} names={actors} />
      {children}
    </div>
  );
}
