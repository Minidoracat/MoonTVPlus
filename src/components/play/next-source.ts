import { isOtherVoice } from '@/lib/dub';
import {
  buildSourceTestKey,
  getActiveTVBoxBridgeLine,
  getTVBoxBridgeLines,
} from '@/lib/tvbox-bridge.shared';
import type { SearchResult } from '@/lib/types';
import { knownPlays } from '@/hooks/useDubs';

/** 從目前的往後輪，跳過測過或這一輪試過不行的；有這一集的先挑。配音不一樣的不挑，那要自己選 */
export const findNextSource = ({
  sources,
  source,
  id,
  episodeIndex,
  dub,
  playing,
  tests,
  failed,
}: {
  sources: SearchResult[];
  source: string;
  id: string;
  episodeIndex: number;
  /** 現在播的是哪種配音 */
  dub?: string;
  /** 現在這個來源的檔名 */
  playing?: string[];
  tests: ReadonlyMap<string, { hasError?: boolean }>;
  /** 這一輪試過不行的，鍵是 buildSourceTestKey(source, id) */
  failed: ReadonlySet<string>;
}) => {
  const at = sources.findIndex(
    (item) => item.source === source && item.id === id
  );
  const others = [
    ...sources.slice(at + 1),
    ...sources.slice(0, Math.max(at, 0)),
  ].flatMap<{
    item: SearchResult;
    line?: string;
    file?: number;
    list: string[];
  }>((item) => {
    const broken = (line?: string) =>
      tests.get(buildSourceTestKey(item.source, item.id, line))?.hasError;
    if (failed.has(buildSourceTestKey(item.source, item.id))) return [];
    const same = knownPlays(item, episodeIndex, playing).find(
      (play) => !isOtherVoice(play.dub, dub)
    );
    if (!same) return [];
    const lines = getTVBoxBridgeLines(item);
    if (!lines.length) {
      return broken() ? [] : [{ item, file: same.file, list: item.episodes }];
    }
    // TVBox 是一條線路一個結果，全部不行才算這個來源不行
    const active = getActiveTVBoxBridgeLine(item);
    const line =
      active && !broken(active.name)
        ? active
        : lines.find(({ name }) => !broken(name));
    return line ? [{ item, line: line.name, list: line.episodes }] : [];
  });
  return (
    others.find(({ list, file = episodeIndex }) => list?.length > file) ??
    others[0]
  );
};
