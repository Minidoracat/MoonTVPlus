'use client';

import { ScanLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Btn, Note, Sheet } from '@/components/ui';

import { readTvCode } from './tv-code';

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    /** TypeScript 還沒收進來；iPhone 和 Firefox 沒有 */
    BarcodeDetector?: new (options: { formats: string[] }) => Detector;
  }
}

const SELF =
  '也可以直接用手機內建的相機掃，掃到後打開它給的網址。要讓電視登入的話，輸入電視上的號碼也行。';
const byCode = (
  <Btn sm href='/tv-code'>
    輸入電視上的號碼
  </Btn>
);

/** 用這台的相機掃電視上的 QR code */
export function TvScanner({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title='掃電視上的 QR code'
      sub='把電視上的 QR code 放進框裡，掃到就會自己打開下一頁。'
    >
      <Camera />
    </Sheet>
  );
}

function Camera() {
  const video = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  /** 掃不下去的原因：瀏覽器沒有這個功能（iPhone 就是），或相機開不了 */
  const [blocked, setBlocked] = useState<'browser' | 'camera'>();
  const [hint, setHint] = useState('正在打開相機');

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer = 0;
    let stopped = false;
    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    const start = async () => {
      const Detect = window.BarcodeDetector;
      if (!Detect || !navigator.mediaDevices?.getUserMedia) {
        setBlocked('browser');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        // 等相機的時候面板已經關了
        if (stopped || !video.current) {
          stop();
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
      } catch {
        if (stopped) return;
        stop();
        setBlocked('camera');
        return;
      }
      const detector = new Detect({ formats: ['qr_code'] });
      setHint('正在找 QR code');
      const scan = async () => {
        const [code] = await detector
          .detect(video.current as HTMLVideoElement)
          .catch(() => []);
        if (stopped) return;
        if (code?.rawValue) {
          const { href, problem = '' } = readTvCode(
            code.rawValue,
            window.location.origin
          );
          if (href) {
            stop();
            setHint('掃到了，正在打開');
            window.location.href = href;
            return;
          }
          setHint(problem);
        }
        timer = window.setTimeout(scan, 350);
      };
      void scan();
    };

    void start();
    return stop;
  }, [attempt]);

  if (blocked === 'browser') {
    return (
      <Note title='這個瀏覽器不能在這裡掃' acts={byCode}>
        {SELF}
      </Note>
    );
  }
  if (blocked) {
    return (
      <Note
        kind='bad'
        title='相機打不開'
        acts={
          <>
            <Btn
              sm
              onClick={() => {
                setBlocked(undefined);
                setAttempt((count) => count + 1);
              }}
            >
              再試一次
            </Btn>
            {byCode}
          </>
        }
      >
        要先在瀏覽器裡允許這個網站使用相機，再試一次。{SELF}
      </Note>
    );
  }
  return (
    <>
      <div className='ui-sa-cam'>
        <ScanLine className='ui-ic' aria-hidden />
        <video ref={video} muted playsInline aria-label='相機畫面' />
      </div>
      <p role='status'>{hint}</p>
    </>
  );
}
