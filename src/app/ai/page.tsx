'use client';

import {
  type LucideIcon,
  ArrowRight,
  Bot,
  CalendarDays,
  Heart,
  Star,
  Users,
} from 'lucide-react';
import { useSyncExternalStore } from 'react';

import '@/styles/ui/play.css';

import { useAIChat } from '@/hooks/useAIChat';
import { usePlayRecords } from '@/hooks/useMine';

import { ABOUT, AIAsk, AIClear, AIMessages } from '@/components/ai/AIChat';
import PageLayout, { Zone } from '@/components/PageLayout';
import { useSite } from '@/components/SiteProvider';
import { Btn, Chip, Empty, Pic } from '@/components/ui';

const WELCOME = '我會上網查片單，也看得到你的收藏和紀錄。';
const noChange = () => () => undefined;

const QUESTIONS: [LucideIcon, string][] = [
  [Star, '推薦幾部高分電影'],
  [CalendarDays, '最近有什麼新片上映'],
  [Heart, '從我的收藏挑一部今晚看'],
  [Users, '找一部適合全家一起看的'],
];

export default function AIPage() {
  const { features } = useSite();
  if (features.ai) return <Ask />;
  return (
    <PageLayout title='AI 問片'>
      <Empty
        icon={Bot}
        title='現在不能用 AI 問片'
        acts={
          <>
            {features.admin && <Btn href='/admin?s=ai'>去後台設定</Btn>}
            <Btn href='/search'>搜尋片名</Btn>
          </>
        }
      >
        {features.admin
          ? '這個網站還沒有打開 AI，或是還沒填 AI 的設定。'
          : '這個網站沒有打開，或是你的帳號不能用。要用的話請找站長。'}
      </Empty>
    </PageLayout>
  );
}

function Ask() {
  // 站長自己寫的開場白只有瀏覽器讀得到，伺服器先畫預設那句
  const welcome = useSyncExternalStore(
    noChange,
    () => window.RUNTIME_CONFIG?.AI_DEFAULT_MESSAGE_NO_VIDEO || WELCOME,
    () => WELCOME
  );
  const chat = useAIChat(welcome);
  const asked = chat.messages.length > 1;
  const recent = usePlayRecords()?.find(({ origin }) => origin !== 'live');
  return (
    <PageLayout
      title='AI 問片'
      zone={
        <Zone
          title='AI 問片'
          right={asked ? <AIClear chat={chat} /> : undefined}
        />
      }
      className='ui-pb-av'
    >
      <div className='ui-pb-ai'>
        {!asked && (
          <>
            <h2 className='ui-pb-hi'>想看什麼，用說的就好</h2>
            <p className='ui-dim'>{welcome}</p>
            <div className='ui-pb-qs'>
              {QUESTIONS.map(([Icon, question]) => (
                <button
                  key={question}
                  type='button'
                  onClick={() => chat.ask(question)}
                >
                  <Icon className='ui-ic' aria-hidden />
                  <span>{question}</span>
                  <ArrowRight className='ui-ic' aria-hidden />
                </button>
              ))}
            </div>
            {recent && (
              <section className='ui-pb-ab'>
                <Pic src={recent.cover} />
                <div>
                  <h3>想聊剛看過的《{recent.title}》？</h3>
                  <div className='ui-row'>
                    {ABOUT.map((question) => (
                      <Chip
                        key={question}
                        onClick={() =>
                          chat.ask(`《${recent.title}》${question}`)
                        }
                      >
                        {question}
                      </Chip>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
        <AIMessages chat={chat} />
        <AIAsk chat={chat} label='說說你想看什麼' />
      </div>
    </PageLayout>
  );
}
