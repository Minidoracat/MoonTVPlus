'use client';

/**
 * 連外框都壞了才會看到，共用樣式可能載入了、也可能沒有。
 * 所以只用瀏覽器自己的顏色和字型，每條都掛在 .oops 底下蓋過共用樣式。
 */
const CSS = `
:root { color-scheme: light dark; }
body.oops {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-content: center;
  padding: 24px;
  box-sizing: border-box;
  background: Canvas;
  color: CanvasText;
  font: 1.0625rem/1.6 system-ui, -apple-system, 'PingFang TC', 'Microsoft JhengHei', sans-serif;
}
.oops main { max-width: 26rem; }
.oops h1 { margin: 0 0 8px; font-size: 1.75rem; font-weight: 800; line-height: 1.3; }
.oops p { margin: 0 0 20px; }
.oops div { display: grid; gap: 10px; margin-bottom: 20px; }
.oops button {
  min-height: 50px;
  border: 1px solid;
  border-radius: 12px;
  background: Canvas;
  color: CanvasText;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.oops button:first-child { background: CanvasText; color: Canvas; }
.oops button:focus-visible { outline: 3px solid Highlight; outline-offset: 3px; }
`;

export default function GlobalError() {
  return (
    <html lang='zh-Hant'>
      <head>
        <title>網站打不開</title>
        <meta name='viewport' content='width=device-width, initial-scale=1' />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body className='oops'>
        <main>
          <h1>網站現在打不開</h1>
          <p>不是你按錯。看到哪裡都有存好，再試一次通常就會好。</p>
          <div>
            <button type='button' onClick={() => window.location.reload()}>
              再試一次
            </button>
            <button type='button' onClick={() => window.location.assign('/')}>
              回首頁
            </button>
          </div>
          <p>一直這樣，請跟站長說你剛剛按了什麼。</p>
        </main>
      </body>
    </html>
  );
}
