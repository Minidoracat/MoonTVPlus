'use client';

import {
  type LucideIcon,
  Cpu,
  Download,
  MessageSquareText,
  Monitor,
  Puzzle,
  Smartphone,
  Tv,
} from 'lucide-react';
import { useState } from 'react';

import { AccountFrame } from '@/components/account/AccountFrame';
import { Btn, Li, List, Sheet } from '@/components/ui';

/** 最後一格 true 是上游作者改過的版本，和原本那個 App 不一樣 */
const APPS: [LucideIcon, string, string, string, boolean?][] = [
  [
    Monitor,
    'MoonTVPlus-PC',
    'Windows 電腦。私人影庫的 MKV 影片也能直接播',
    'https://github.com/mtvpls/MoonTVPlus-PC/releases',
  ],
  [
    Smartphone,
    'Selene',
    '手機、平板和電腦',
    'https://github.com/mtvpls/Selene-Build/releases',
    true,
  ],
  [
    Tv,
    'OrionTV',
    'Android TV 和電視盒',
    'https://github.com/mtvpls/OrionTV_Build/tags',
    true,
  ],
  [
    Cpu,
    '私人影庫轉檔程式',
    '沒聲音、沒字幕的 MKV 靠它轉好再播，要裝在效能好的電腦上',
    'https://github.com/mtvpls/moontvplus-transcoder/tags',
  ],
  [
    Puzzle,
    '瀏覽器外掛',
    '讓私人影庫的影片可以提高畫質',
    'https://github.com/mtvpls/moontvplus-extension/releases',
  ],
];

export default function AppsPage() {
  const [statement, setStatement] = useState(false);
  return (
    <AccountFrame page='apps'>
      <p className='ui-sa-tip'>
        直接用瀏覽器就能看，下面是想裝程式時才需要。想在手機桌面放一個圖示，iPhone
        在 Safari 按「分享」選「加入主畫面」，Android 在 Chrome
        按右上角的三個點選「加到主畫面」。
      </p>
      <List>
        {APPS.map(([icon, name, sub, href, changed]) => (
          <Li
            key={name}
            plain
            icon={icon}
            name={name}
            sub={
              <>
                {sub}
                {changed && (
                  <>
                    <br />
                    由本站作者改過的版本
                  </>
                )}
              </>
            }
            right={
              <Btn
                sm
                icon={Download}
                href={href}
                newTab
                aria-label={`下載 ${name}`}
              >
                下載
              </Btn>
            }
          />
        ))}
      </List>
      <div className='ui-sa-out'>
        <Btn
          kind='q'
          icon={MessageSquareText}
          onClick={() => setStatement(true)}
        >
          看原作者的聲明
        </Btn>
      </div>
      <Sheet
        open={statement}
        onClose={() => setStatement(false)}
        title='原作者的聲明'
        sub='MoonTVPlus 原作者寫的，照原文放在這裡。'
      >
        <div className='ui-stack' translate='no' lang='zh-CN'>
          <p>
            抄袭狗SzeMeng76毫无廉耻，盯着本项目的commit区，疯狂抄袭。警告亦全当看不见，实为开源界耻辱。
          </p>
          <p>
            超分，观影室，豆瓣反爬，精确搜索等等等等，直接抄袭，最不要脸的就是，刚更新一版，几小时后直接抄走。
          </p>
          <p>2026-02-25：抄袭emby功能</p>
        </div>
      </Sheet>
    </AccountFrame>
  );
}
