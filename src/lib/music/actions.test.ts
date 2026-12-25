import {
  type MusicEngine,
  connectMusic,
  dropWaiting,
  onMusicWanted,
  playMusicLater,
  playMusicSong,
} from './actions';
import type { Song } from './types';

const song = (id: string): Song => ({
  id,
  name: id,
  artist: '',
  platform: 'wy',
});

const engine = {
  playSong: jest.fn(),
  playLater: jest.fn(),
} as unknown as jest.Mocked<MusicEngine>;
let disconnect: () => void = () => undefined;

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  disconnect();
  dropWaiting();
});

it('播放器還沒載好就連按三首，載好後只播最後一首', () => {
  const load = jest.fn();
  onMusicWanted(load);
  playMusicSong(song('a'));
  playMusicLater(song('b'));
  playMusicSong(song('c'));
  expect(load).toHaveBeenCalled();

  disconnect = connectMusic(() => engine);
  expect(engine.playSong.mock.calls).toEqual([[song('c')]]);
  // 排到後面的不是播放，要留著
  expect(engine.playLater.mock.calls).toEqual([[song('b')]]);
});

it('播放器沒載成，再按一次會重載，而且不會播到先前按的', () => {
  const load = jest.fn();
  onMusicWanted(load);
  playMusicSong(song('a'));
  dropWaiting();
  playMusicLater(song('b'));
  expect(load).toHaveBeenCalledTimes(2);

  disconnect = connectMusic(() => engine);
  expect(engine.playSong).not.toHaveBeenCalled();
  expect(engine.playLater).toHaveBeenCalledTimes(1);
});
