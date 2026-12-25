'use client';

import { usePathname } from 'next/navigation';

import type { VideoContext } from '@/lib/ai-orchestrator';
import { chatKey, useAIChat } from '@/hooks/useAIChat';

import { ABOUT, AIAsk, AIClear, AIMessages } from '@/components/ai/AIChat';
import { Chip, Sheet } from '@/components/ui';

interface AIChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  context?: VideoContext;
  /** 站長寫的開場白；沒給就用這裡的 */
  welcomeMessage?: string;
  onStreamingChange?: (isStreaming: boolean) => void;
  /** 電腦上靠右放，不擋影片 */
  useDrawer?: boolean;
  drawerWidth?: string;
}

/** 問這部片。關掉面板回答還會繼續寫，再打開就看得到 */
export default function AIChatPanel(props: AIChatPanelProps) {
  return <Panel key={chatKey(props.context)} {...props} />;
}

function Panel({
  isOpen,
  onClose,
  context,
  welcomeMessage,
  onStreamingChange,
  useDrawer,
}: AIChatPanelProps) {
  const watching = usePathname() === '/play';
  const title = context?.title;
  let welcome = '劇情、演員、評價，想知道什麼都可以問。';
  if (watching && title) {
    const episode = context.currentEpisode
      ? ` 第 ${context.currentEpisode} 集`
      : '';
    welcome = `正在看《${title}》${episode}。劇情、演員、評價都可以問，影片不會停。`;
  }
  const opening = welcomeMessage || welcome;
  const chat = useAIChat(opening, context, onStreamingChange);
  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={watching ? '邊看邊問 AI' : 'AI 問片'}
      sub={title && !watching ? `聊聊《${title}》` : undefined}
      className={useDrawer ? 'ui-pb-side' : undefined}
      foot={
        <AIAsk
          chat={chat}
          label='說說你想知道什麼'
          autoFocus={isOpen && window.matchMedia('(min-width: 900px)').matches}
        />
      }
    >
      <div className='ui-pb-log'>
        <AIClear chat={chat} />
        <p>{opening}</p>
        {title && (
          <div className='ui-row'>
            {ABOUT.map((question) => (
              <Chip
                key={question}
                disabled={chat.streaming}
                onClick={() => chat.ask(question)}
              >
                {question}
              </Chip>
            ))}
          </div>
        )}
        <AIMessages chat={chat} about={title} canOpen={!watching} />
      </div>
    </Sheet>
  );
}
