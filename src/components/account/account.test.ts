import { Smartphone, Tv } from 'lucide-react';

import type { Notification } from '@/lib/types';

import { iconOf, nameOf } from './devices';
import { noticeOf, when } from './notice';
import { parseChangelog } from './parse-changelog';
import { readTvCode } from './tv-code';

const notice = (extra: Partial<Notification>, isAdmin = false) =>
  noticeOf(
    {
      id: '1',
      type: 'system',
      title: '标题',
      message: '內容',
      timestamp: 0,
      read: false,
      ...extra,
    },
    isAdmin
  );

describe('noticeOf', () => {
  it('收藏更新：說多了幾集，按了直接播', () => {
    const { name, what, href } = notice({
      type: 'favorite_update',
      metadata: {
        source: 'a',
        id: '9',
        title: '繁花',
        old_episodes: 28,
        new_episodes: 30,
      },
    });
    expect(name).toBe('繁花');
    expect(what).toBe('更新到第 30 集，多了 2 集');
    expect(href).toMatch(/^\/play\?/);
    const params = new URLSearchParams(href?.split('?')[1]);
    expect([params.get('source'), params.get('id')]).toEqual(['a', '9']);
  });

  it('求的片：知道是哪個來源就直接播，不知道才去求片頁', () => {
    const message = '您求的《三体》已上架';
    const type = 'request_fulfilled';
    expect(
      notice({ type, message, metadata: { source: 'a', id: '9' } }).href
    ).toMatch(/^\/play\?/);
    expect(
      notice({ type, message, metadata: { requestId: 'r' } })
    ).toMatchObject({ name: '三体', href: '/movie-request' });
  });

  it('有人求片：管理者去後台，也想看的寫出人數', () => {
    const metadata = { requestId: 'r' };
    const first = notice(
      { type: 'movie_request', message: '家人乙 求片：狂飙 第1季', metadata },
      true
    );
    expect(first).toMatchObject({
      name: '狂飙 第1季',
      what: '家人乙想看這部，等你處理',
      href: '/admin?s=request',
    });
    expect(
      notice({
        type: 'movie_request',
        message: '朋友丙 也想看：狂飙 第1季 (3人)',
        metadata,
      })
    ).toMatchObject({
      name: '狂飙 第1季',
      what: '朋友丙也想看，現在有 3 個人',
      href: '/movie-request',
    });
  });

  it('追番和漫畫', () => {
    expect(
      notice({
        type: 'anime_subscription_update',
        metadata: { subscriptionTitle: '芙莉蓮', episodes: [47, 48] },
      })
    ).toMatchObject({
      line: '芙莉蓮第 47、48 集下載好了',
      href: '/private-library',
    });
    const manga = notice({
      type: 'manga_update',
      message: '《海街日记》新增 2 话，已更新至 第18话',
      metadata: {
        sourceId: 'm',
        mangaId: '7',
        title: '海街日记',
        latestChapterName: '第18话',
      },
    });
    expect(manga.what).toBe('漫畫更新到第18话，多了 2 話');
    expect(manga.href).toMatch(/^\/manga\/detail\?mangaId=7&sourceId=m&/);
  });

  it('認不得的型別照原文，不能按', () => {
    expect(notice({})).toEqual({ name: '标题', what: '內容', line: '标题' });
  });
});

it('登入中的裝置：掃碼登入的電視認得出來', () => {
  expect(['Chrome on TV', 'Unknown Device on TV'].map(nameOf)).toEqual([
    '電視　Chrome',
    '電視',
  ]);
  expect(iconOf('Chrome on TV')).toBe(Tv);
  expect(nameOf('Safari on iOS')).toBe('iOS　Safari');
  expect(iconOf('Safari on iOS')).toBe(Smartphone);
});

it('when：今天、昨天、今年、更早', () => {
  const now = new Date(2026, 0, 1, 12, 0);
  expect(when(+new Date(2026, 0, 1, 8, 5), now)).toBe('今天 08:05');
  expect(when(+new Date(2025, 11, 31, 23, 59), now)).toBe('昨天 23:59');
  expect(when(+new Date(2025, 11, 30, 9, 0), now)).toBe('2025/12/30');
  const june = new Date(2026, 5, 1);
  expect(when(+new Date(2026, 0, 2, 9, 0), june)).toBe('01/02 09:00');
});

describe('readTvCode', () => {
  const origin = 'https://tv.example';
  const read = (raw: string) => readTvCode(raw, origin);

  it('只收這個網站的登入碼和電視 App 的遙控器', () => {
    expect(read(`${origin}/qr-login?token=a%2Fb`).href).toBe(
      '/qr-login?token=a%2Fb'
    );
    expect(read('http://192.168.1.5:9978/remote?token=x').href).toBe(
      'http://192.168.1.5:9978/remote?token=x'
    );
  });

  it.each([
    'https://evil.example/qr-login?token=x',
    'javascript:alert(1)//remote?token=x',
    `${origin}/qr-login`,
    'http://192.168.1.5:9978/remote',
    'http://',
    '隨便一段字',
  ])('%s 不打開，要說原因', (raw) => {
    const { href, problem } = read(raw);
    expect(href).toBeUndefined();
    expect(problem).toBeTruthy();
  });
});

it('parseChangelog：分類、沒分類算改進', () => {
  expect(
    parseChangelog(
      '## [2.0.0] - 2026-01-02\n\n- 沒分類\n### Added\n- 甲\n### Fixed\n- 乙\n## [1.9.0] - 2026-01-01\n### Changed\n- 丙\n'
    )
  ).toEqual([
    {
      version: '2.0.0',
      date: '2026-01-02',
      added: ['甲'],
      changed: ['沒分類'],
      fixed: ['乙'],
    },
    {
      version: '1.9.0',
      date: '2026-01-01',
      added: [],
      changed: ['丙'],
      fixed: [],
    },
  ]);
});
