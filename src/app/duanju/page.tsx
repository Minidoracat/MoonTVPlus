'use client';

import { FolderSearch, Library, RefreshCw } from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import '@/styles/ui/film.css';

import {
  CategoryNode,
  getChildCategories,
  getParentCategories,
  isHierarchicalCategories,
  pickDefaultSelection,
} from '@/lib/category-tree';
import { playHref, recordTarget } from '@/lib/play-link';
import { SearchResult } from '@/lib/types';
import { type SavedRecord, usePlayRecords } from '@/hooks/useMine';

import PageLayout, { Zone } from '@/components/PageLayout';
import {
  Act,
  Bar,
  Btn,
  Chip,
  Empty,
  Note,
  Pic,
  Rail,
  ScrollRow,
  Sec,
  Sheet,
  Skel,
  Tabs,
} from '@/components/ui';
import VideoCard from '@/components/VideoCard';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import {
  getPageScrollTop,
  ListEnd,
  scrollPageTo,
  SourceButton,
  SourceDown,
  SourceList,
  SpeedButton,
  useIsomorphicLayoutEffect,
} from '../source-search/browse';
import { type Site, useSourceSpeeds } from '../source-search/source-speed';

interface DuanjuSource extends Site {
  api: string;
  typeId?: string;
  typeName?: string;
}

// 看片前存的瀏覽位置，回來時還原
const DUANJU_STATE_KEY = 'duanju_state';

interface DuanjuSnapshot {
  sources: DuanjuSource[];
  selectedSource: string;
  categories: CategoryNode[];
  selectedParentCategory: string;
  selectedCategory: string;
  videos: SearchResult[];
  currentPage: number;
  hasMore: boolean;
  scrollTop: number;
}

// 讀出來就刪掉：只在看完片回來時還原一次
const consumeSnapshot = (): DuanjuSnapshot | null => {
  try {
    const raw = sessionStorage.getItem(DUANJU_STATE_KEY);
    sessionStorage.removeItem(DUANJU_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DuanjuSnapshot;
    if (
      !parsed?.selectedSource ||
      !Array.isArray(parsed.sources) ||
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.videos) ||
      parsed.videos.length === 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const load = async (path: string, signal: AbortSignal) => {
  const response = await fetch(`/api/duanju/${path}`, { signal });
  const data = await response.json();
  if (data.code !== 200 || !Array.isArray(data.data)) {
    throw new Error(data.message || '短劇沒有讀到');
  }
  return data;
};

function Watching({
  records,
  onBeforeNavigate,
}: {
  records: SavedRecord[];
  onBeforeNavigate: () => void;
}) {
  const inRoom = Boolean(useWatchRoomContextSafe()?.currentRoom);
  return (
    <Sec title='接著看'>
      <Rail>
        {records.map((record) => {
          const { key, title, cover, index, total_episodes: total } = record;
          return (
            <Act
              key={key}
              className='ui-pc ui-rd'
              href={playHref(recordTarget(key, record), inRoom)}
              onClick={onBeforeNavigate}
            >
              <Pic src={cover} kind='q'>
                {Boolean(record.new_episodes) && (
                  <em className='ui-flag'>多 {record.new_episodes} 集</em>
                )}
              </Pic>
              <Bar value={total ? index / total : 0} label='看到哪' />
              <span className='ui-tx'>
                <b>{title}</b>
                <small className='ui-num'>
                  <span>看到第 {index} 集</span>
                  <span>共 {total} 集</span>
                </small>
              </span>
            </Act>
          );
        })}
      </Rail>
    </Sec>
  );
}

export default function DuanjuPage() {
  const [sources, setSources] = useState<DuanjuSource[]>([]);
  const [selectedSource, setSelectedSource] = useState('');
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [selectedParentCategory, setSelectedParentCategory] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [videos, setVideos] = useState<SearchResult[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  // 清單是替哪個來源、哪個分類載的：和目前選的不同就是還在等，不能說「沒有」
  const [listFor, setListFor] = useState('');
  const [failed, setFailed] = useState<'sources' | 'videos' | null>(null);
  const [tries, setTries] = useState({ sources: 0, categories: 0, videos: 0 });
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [picking, setPicking] = useState(false);
  const records = usePlayRecords();
  const speeds = useSourceSpeeds();
  const { mark } = speeds;
  // 還沒確認有沒有要還原的位置之前不發請求，免得蓋掉還原的資料
  const [restoreChecked, setRestoreChecked] = useState(false);
  const snapshotRef = useRef<DuanjuSnapshot | null>(null);
  const pendingScrollTopRef = useRef<number | null>(null);
  // 還原時要跳過一次「讀分類」和「讀清單」
  const skipCategoryFetchRef = useRef(false);
  const skipVideoFetchRef = useRef(false);

  const listKey = `${selectedSource}\n${selectedCategory}`;
  const typeId = sources.find((item) => item.key === selectedSource)?.typeId;

  // 還原看片前的位置
  useIsomorphicLayoutEffect(() => {
    const snapshot = consumeSnapshot();
    if (snapshot) {
      skipCategoryFetchRef.current = true;
      skipVideoFetchRef.current = true;
      pendingScrollTopRef.current = snapshot.scrollTop;
      setSources(snapshot.sources);
      setSelectedSource(snapshot.selectedSource);
      setCategories(snapshot.categories);
      setSelectedParentCategory(snapshot.selectedParentCategory);
      setSelectedCategory(snapshot.selectedCategory);
      setVideos(snapshot.videos);
      setListFor(`${snapshot.selectedSource}\n${snapshot.selectedCategory}`);
      setCurrentPage(snapshot.currentPage);
      setHasMore(snapshot.hasMore);
    }
    setRestoreChecked(true);
  }, []);

  // 清單和上面那排「接著看」都畫好之後再捲回去，位置才不會差一截
  const isReady = videos.length > 0 && records !== null;
  useIsomorphicLayoutEffect(() => {
    const target = pendingScrollTopRef.current;
    if (target == null || !isReady) return;

    pendingScrollTopRef.current = null;
    scrollPageTo(target);
    const rafId = requestAnimationFrame(() => scrollPageTo(target));
    return () => cancelAnimationFrame(rafId);
  }, [isReady]);

  // 隨時備著最新的狀態，去看片前存起來
  useEffect(() => {
    snapshotRef.current = {
      sources,
      selectedSource,
      categories,
      selectedParentCategory,
      selectedCategory,
      videos,
      // 這一頁還沒讀到就退一頁，回來時才會重讀、不會缺一頁
      currentPage:
        (isLoadingVideos || failed === 'videos') && currentPage > 1
          ? currentPage - 1
          : currentPage,
      hasMore,
      scrollTop: 0,
    };
  });

  const saveSnapshot = useCallback(() => {
    const snapshot = snapshotRef.current;
    if (!snapshot || snapshot.videos.length === 0) return;
    try {
      sessionStorage.setItem(
        DUANJU_STATE_KEY,
        JSON.stringify({ ...snapshot, scrollTop: getPageScrollTop() })
      );
    } catch {
      // 存不進去（例如太大）只是回來時要從頭逛
    }
  }, []);

  const restartList = () => {
    setCurrentPage(1);
    setVideos([]);
    setHasMore(true);
    setListFor('');
    setFailed(null);
  };

  // 有短劇的來源
  useEffect(() => {
    if (!restoreChecked) return;
    const controller = new AbortController();
    const fetchSources = async () => {
      setIsLoadingSources(true);
      setFailed(null);
      try {
        const { data } = await load('sources', controller.signal);
        const list = data as DuanjuSource[];
        setSources(list);
        // 還原的來源還在就不換，否則從第一個開始
        setSelectedSource((previous) =>
          list.some((source) => source.key === previous)
            ? previous
            : list[0]?.key || ''
        );
      } catch {
        if (!controller.signal.aborted) setFailed('sources');
      } finally {
        if (!controller.signal.aborted) setIsLoadingSources(false);
      }
    };
    fetchSources();
    return () => controller.abort();
  }, [restoreChecked, tries.sources]);

  const handleSourceChange = (sourceKey: string) => {
    setPicking(false);
    if (sourceKey === selectedSource) return;
    setSelectedSource(sourceKey);
    setCategories([]);
    setSelectedParentCategory('');
    // 先用來源標好的短劇分類直接讀清單，分類讀到後再細分
    setSelectedCategory(
      sources.find((item) => item.key === sourceKey)?.typeId || ''
    );
    restartList();
  };

  // 這個來源的短劇分類（可能有兩層）
  useEffect(() => {
    if (!restoreChecked || !selectedSource) return;
    if (skipCategoryFetchRef.current) {
      skipCategoryFetchRef.current = false;
      return;
    }
    const controller = new AbortController();
    const fetchCategories = async () => {
      try {
        const { data } = await load(
          `categories?source=${encodeURIComponent(selectedSource)}`,
          controller.signal
        );
        const list = data as CategoryNode[];
        const parents = isHierarchicalCategories(list)
          ? getParentCategories(list)
          : [];
        const multiParent = parents.length > 1;
        const preferred = list.find((item) => item.id === typeId);
        let { parent, category } = pickDefaultSelection(list);
        if (preferred) {
          const { id, pid } = preferred;
          parent = pid && list.some((item) => item.id === pid) ? pid : id;
          // 和自己按大類一樣，落到第一個小類
          category =
            (multiParent && getChildCategories(list, id)[0]?.id) || id;
        }
        setCategories(list);
        setSelectedParentCategory(multiParent ? parent : '');
        setSelectedCategory(category);
        if (category !== typeId) {
          setCurrentPage(1);
          setVideos([]);
        }
        if (!category) setListFor(`${selectedSource}\n`);
      } catch {
        if (controller.signal.aborted) return;
        // 分類讀不到時退回來源標好的短劇分類，清單還是能看
        setSelectedParentCategory('');
        setSelectedCategory(typeId || '');
        if (!typeId) setFailed('videos');
      }
    };
    fetchCategories();
    return () => controller.abort();
  }, [restoreChecked, selectedSource, typeId, tries.categories]);

  const handleCategoryChange = (value: string) => {
    if (value === selectedCategory) return;
    setSelectedCategory(value);
    restartList();
  };

  // 換大類時落到它的第一個小類
  const handleParentCategoryChange = (value: string) => {
    setSelectedParentCategory(value);
    handleCategoryChange(getChildCategories(categories, value)[0]?.id ?? value);
  };

  useEffect(() => {
    if (!restoreChecked || !selectedSource || !selectedCategory) return;
    if (skipVideoFetchRef.current) {
      skipVideoFetchRef.current = false;
      return;
    }
    const controller = new AbortController();
    const fetchVideos = async () => {
      setIsLoadingVideos(true);
      setFailed(null);
      try {
        const { data, page, pageCount } = await load(
          `videos?${new URLSearchParams({
            source: selectedSource,
            categoryId: selectedCategory,
            page: String(currentPage),
          })}`,
          controller.signal
        );
        setVideos((previous) =>
          currentPage === 1 ? data : [...previous, ...data]
        );
        setHasMore(page < pageCount);
        if (currentPage === 1) mark(selectedSource, true);
      } catch {
        if (controller.signal.aborted) return;
        setFailed('videos');
        if (currentPage === 1) mark(selectedSource, false);
      } finally {
        if (!controller.signal.aborted) {
          setListFor(`${selectedSource}\n${selectedCategory}`);
          setIsLoadingVideos(false);
        }
      }
    };
    fetchVideos();
    return () => controller.abort();
  }, [
    restoreChecked,
    selectedSource,
    selectedCategory,
    currentPage,
    tries.videos,
    mark,
  ]);

  const loadMore = useCallback(
    () => setCurrentPage((previous) => previous + 1),
    []
  );
  const retry = (stage: keyof typeof tries) => {
    setFailed(null);
    setTries((previous) => ({ ...previous, [stage]: previous[stage] + 1 }));
  };
  // 連分類都沒有就從分類讀起
  const retryList = () => retry(selectedCategory ? 'videos' : 'categories');

  // 好幾個大類才分兩層；只有一個大類時和它的小類排成一排，掛在大類下的片也看得到
  const parentCategories = isHierarchicalCategories(categories)
    ? getParentCategories(categories)
    : [];
  const isMultiParent = parentCategories.length > 1;
  let shownCategories = categories;
  if (isMultiParent) {
    shownCategories = getChildCategories(categories, selectedParentCategory);
  } else if (parentCategories.length) {
    shownCategories = [
      ...parentCategories,
      ...getChildCategories(categories, parentCategories[0].id),
    ];
  }

  const watching = records?.filter((record) => record.is_duanju) ?? [];
  const sourceName =
    sources.find((item) => item.key === selectedSource)?.name ?? '選來源';

  let list: ReactNode;
  if (failed === 'videos' && !videos.length) {
    list = (
      <SourceDown
        sites={sources}
        current={selectedSource}
        speeds={speeds}
        onSwitch={handleSourceChange}
        onRetry={retryList}
      />
    );
  } else if (listFor !== listKey || (isLoadingVideos && !videos.length)) {
    list = <Skel count={12} kind='q' />;
  } else if (!videos.length) {
    list = (
      <Empty icon={FolderSearch} title='這個分類沒有短劇'>
        換一個分類看看，或換別的來源。
      </Empty>
    );
  } else {
    list = (
      <>
        <div className='ui-grid'>
          {videos.map((item) => (
            <VideoCard
              key={`${item.source}+${item.id}`}
              from='source-search'
              type='tv'
              isDuanju
              id={item.id}
              title={item.title}
              poster={item.poster}
              episodes={item.episodes.length}
              currentEpisode={
                watching.find(({ key }) => key === `${item.source}+${item.id}`)
                  ?.index
              }
              source={item.source}
              source_name={item.source_name}
              douban_id={item.douban_id}
              year={item.year}
              cmsData={{
                desc: item.desc,
                episodes: item.episodes,
                episodes_titles: item.episodes_titles,
              }}
              onBeforeNavigate={saveSnapshot}
            />
          ))}
        </div>
        <ListEnd
          count={videos.length}
          hasMore={hasMore}
          loading={isLoadingVideos}
          failed={failed === 'videos'}
          onMore={loadMore}
          onRetry={retryList}
        />
      </>
    );
  }

  let body: ReactNode;
  if (failed === 'sources' && !sources.length) {
    body = (
      <Note
        kind='bad'
        title='短劇讀不到'
        acts={
          <Btn kind='p' icon={RefreshCw} onClick={() => retry('sources')}>
            再試一次
          </Btn>
        }
      >
        檢查一下網路再試一次。
      </Note>
    );
  } else if (isLoadingSources && !sources.length) {
    body = <Skel count={12} kind='q' />;
  } else if (!sources.length) {
    body = (
      <Empty
        icon={Library}
        title='目前的來源都沒有短劇'
        acts={
          <Btn kind='p' href='/source-search'>
            按來源逛片
          </Btn>
        }
      >
        站長加了有短劇的來源，這裡就會列出來。
      </Empty>
    );
  } else {
    body = (
      <>
        {isMultiParent && (
          <Tabs
            seg
            className='ui-fb-c'
            label='大分類'
            value={selectedParentCategory}
            onChange={handleParentCategoryChange}
            items={parentCategories.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
          />
        )}
        {categories.length > 1 && shownCategories.length > 0 && (
          <ScrollRow className='ui-fb-c' role='group' aria-label='分類'>
            {shownCategories.map(({ id, name }) => (
              <Chip
                key={id}
                on={id === selectedCategory}
                onClick={() => handleCategoryChange(id)}
              >
                {name}
              </Chip>
            ))}
          </ScrollRow>
        )}
        {list}
      </>
    );
  }

  return (
    <PageLayout title='短劇' className='ui-fb' zone={<Zone title='短劇' />}>
      {watching.length > 0 && (
        <Watching records={watching} onBeforeNavigate={saveSnapshot} />
      )}
      <Sec
        title='全部短劇'
        extra={
          sources.length > 0 && (
            <SourceButton name={sourceName} onClick={() => setPicking(true)} />
          )
        }
      >
        {body}
      </Sec>
      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title='選短劇的來源'
        sub='只列出有短劇的來源'
        foot={<SpeedButton sites={sources} speeds={speeds} />}
      >
        <SourceList
          sites={sources}
          value={selectedSource}
          onChange={handleSourceChange}
          speeds={speeds}
        />
      </Sheet>
    </PageLayout>
  );
}
