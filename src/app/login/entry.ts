/** 發生什麼、可以怎麼做 */
export interface Problem {
  title: string;
  text: string;
}

export const NO_NET: Problem = {
  title: '連不上網站',
  text: '檢查一下網路，再按一次。',
};
const SERVER: Problem = {
  title: '網站出了問題',
  text: '等一下再按一次。還是不行就找站長。',
};
const NAME_TAKEN = '這個帳號有人用了，換一個。';

const DISABLED: Problem = { title: '這個帳號被停用了', text: '請找站長。' };
export const NAME_HINT = '3 到 20 個字，用英文、數字或底線';

export const nameError = (name: string) => {
  if (!name) return '還沒填帳號。';
  if (/^[a-zA-Z0-9_]{3,20}$/.test(name)) return '';
  return '帳號要 3 到 20 個字，只能用英文、數字、底線。';
};

/** 登入後要去的地方：只收自己網站的網址，別人給的連結不能把人帶到外面 */
export const safePath = (target: string | null, fallback = '/') => {
  if (!target) return fallback;
  try {
    const url = new URL(target, window.location.origin);
    // 兩條斜線開頭的路徑單獨拿去用，瀏覽器會當成別的網站
    if (
      url.origin !== window.location.origin ||
      url.pathname.startsWith('//')
    ) {
      return fallback;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
};

/** 登入被擋下來的原因：打錯字寫在密碼欄下面，跟打字無關的寫在最上面 */
export const loginError = (
  status: number,
  retryAfter: string | null,
  withName: boolean
): { password?: string; problem?: Problem } => {
  if (status === 401) {
    return {
      password: `${
        withName ? '帳號或密碼' : '密碼'
      }不對。按「顯示」檢查大小寫。`,
    };
  }
  if (status === 403) return { problem: DISABLED };
  if (status === 429) {
    const minutes = Math.max(1, Math.ceil(Number(retryAfter) / 60));
    return {
      problem: { title: '試太多次了', text: `${minutes} 分鐘後再試。` },
    };
  }
  if (status === 400) {
    return {
      problem: { title: '真人驗證沒有過', text: '再驗證一次，然後按登入。' },
    };
  }
  return { problem: SERVER };
};

/** 從別的身分登入失敗會帶著 ?error= 回到登入頁 */
export const oidcError = (error: string, button: string): Problem => {
  if (error.includes('封禁')) return DISABLED;
  if (error.includes('未注册')) {
    return {
      title: '這個身分還沒有帳號',
      text: '請站長幫你開一個，再回來登入。',
    };
  }
  if (error.includes('过期')) {
    return { title: '確認身分的時間過了', text: '再按一次下面的登入就好。' };
  }
  return {
    title: button ? `「${button}」沒有成功` : '公司帳號登入沒有成功',
    text: '再按一次，或改用帳號密碼。還是不行就找站長。',
  };
};

/** 註冊被擋下來的原因：帳號、邀請碼寫在自己的欄位下面，其他寫在按鈕上面 */
export const registerError = (
  status: number,
  message = ''
): { username?: string; invite?: string; note?: Problem } => {
  if (message.includes('已被注册')) {
    return {
      note: {
        title: '這個身分已經有帳號了',
        text: '回登入頁，用同一個身分登入就好。',
      },
    };
  }
  if (status === 409) return { username: NAME_TAKEN };
  if (message.includes('邀请码错误') || message.includes('邀请码格式')) {
    return { invite: '邀請碼不對，再跟站長確認一次。' };
  }
  if (status === 400) {
    return {
      note: { title: '真人驗證沒有過', text: '再驗證一次，然後按註冊。' },
    };
  }
  if (message.includes('信任等级')) {
    return {
      note: { title: '這個身分的信任等級不夠', text: '請站長幫你開帳號。' },
    };
  }
  if (status === 403) {
    return { note: { title: '現在沒有開放註冊', text: '請找站長。' } };
  }
  if (status === 503) {
    return {
      note: { title: '註冊的人太多了', text: '等一下再按一次。' },
    };
  }
  return { note: SERVER };
};
