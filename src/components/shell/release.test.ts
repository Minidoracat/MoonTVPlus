import { latestRelease } from './release';

const LOG = `## [228.0.0] - 2026-01-02

### Added
- 新增甲
- <span style="color:red">重要</span>：新增乙

### Fixed
- 修正丙

## [227.2.0] - 2025-12-30

### Added
- 舊的
`;

describe('latestRelease', () => {
  it('只讀最上面那一版，拿掉標籤', () => {
    expect(latestRelease(LOG)).toEqual({
      version: '228.0.0',
      items: ['新增甲', '重要：新增乙', '修正丙'],
    });
  });

  it('只有一版也讀得完整', () => {
    expect(latestRelease('## [1.0.0]\n- 甲\n- 乙')?.items).toEqual([
      '甲',
      '乙',
    ]);
  });

  it('不是更新紀錄就沒有', () => {
    expect(latestRelease('<html>502</html>')).toBeNull();
  });
});
