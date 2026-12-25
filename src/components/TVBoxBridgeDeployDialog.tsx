'use client';

import { Copy } from 'lucide-react';

import { Btn, Fold, Kv, List, Sheet, toast } from './ui';

const dockerRunExample = `docker run -d \\
  --name tvbox-bridge \\
  --restart unless-stopped \\
  -p 8787:8787 \\
  -e BRIDGE_TOKEN="換成自己的密碼" \\
  -v "$PWD/tvbox-bridge-data:/data" \\
  mtvdkr/tvbox-bridge`;

const composeExample = `services:
  tvbox-bridge:
    image: mtvdkr/tvbox-bridge
    restart: unless-stopped
    ports:
      - "8787:8787"
    environment:
      BRIDGE_TOKEN: "換成自己的密碼"
      # 可以不加：從外面連進來的網址
      # PUBLIC_BASE_URL: "https://bridge.example.com"
      # 可以不加：連外要走的代理
      # HTTPS_PROXY: "http://proxy.example.com:7890"
      # HTTP_PROXY: "http://proxy.example.com:7890"
    volumes:
      - ./tvbox-bridge-data:/data`;

const Code = ({ children, copy }: { children: string; copy: string }) => (
  <>
    <pre className='ui-aa-pre-t' translate='no'>
      {children}
    </pre>
    <div className='ui-acts'>
      <Btn
        icon={Copy}
        onClick={() =>
          // 沒有 https 的網站，瀏覽器不給複製
          navigator.clipboard
            ? navigator.clipboard.writeText(children).then(
                () => toast('已經複製'),
                () => toast('沒有複製成功，請自己選起來複製', { bad: true })
              )
            : toast('這個瀏覽器不讓網頁複製，請自己選起來複製', { bad: true })
        }
      >
        {copy}
      </Btn>
    </div>
  </>
);

const Step = ({ no, name, sub }: { no: number; name: string; sub: string }) => (
  <List>
    <div className='ui-li'>
      <span className='ui-li-t'>
        <b>
          <span className='ui-num'>{no}</span>
          {'　'}
          {name}
        </b>
        <small>{sub}</small>
      </span>
    </div>
  </List>
);

export default function TVBoxBridgeDeployDialog({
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
      wide
      title='安裝 TVBox 橋接'
      sub='要有 Docker。映像檔裡已經有 Java、Node.js 和 Python。'
    >
      <Step
        no={1}
        name='在主機上執行這段指令'
        sub='密碼換成自己的，之後要填回來'
      />
      <Code copy='複製指令'>{dockerRunExample}</Code>
      <div className='ui-aa-gap'>
        <Step
          no={2}
          name='把橋接網址和密碼填回這一頁'
          sub='網址像 http://伺服器IP:8787。和這個網站在同一個 Docker 網路的話，填 http://tvbox-bridge:8787。按「儲存」，狀態會變成「已連上」'
        />
        <Step
          no={3}
          name='填 TVBox 設定的網址，按「載入設定」'
          sub='載入後站點會列在下面'
        />
      </div>
      <div className='ui-aa-gap'>
        <Fold title='可以加的環境變數'>
          <Kv
            rows={[
              ['BRIDGE_TOKEN', '密碼，一定要填'],
              ['PUBLIC_BASE_URL', '從外面連進來的網址'],
              ['HTTPS_PROXY、HTTP_PROXY', '連外要走的代理'],
            ]}
          />
        </Fold>
        <Fold title='用 Docker Compose'>
          <p className='ui-dim ui-aa-tip'>
            和上面的指令選一種就好。存成 compose.yaml，在同一個資料夾執行{' '}
            <code>docker compose up -d</code>。資料會放在 tvbox-bridge-data
            資料夾。
          </p>
          <Code copy='複製設定檔'>{composeExample}</Code>
        </Fold>
      </div>
    </Sheet>
  );
}
