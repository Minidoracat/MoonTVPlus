/**
 * 相機掃到的字是不是電視上的 QR code。
 * 兩種都收：網站的登入碼（/qr-login），和電視 App 同一個 Wi-Fi 的遙控器（/remote）。
 */
export const readTvCode = (
  raw: string,
  origin: string
): { href?: string; problem?: string } => {
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return { problem: '這個 QR code 讀不懂，請對準電視上的那一個。' };
  }
  const token = url.searchParams.get('token');
  if (
    /^https?:$/.test(url.protocol) &&
    token &&
    url.pathname.endsWith('/remote')
  ) {
    return { href: url.href };
  }
  if (url.origin !== origin || url.pathname !== '/qr-login') {
    return { problem: '這不是電視上的 QR code，請對準電視畫面再掃一次。' };
  }
  return token
    ? { href: `/qr-login?token=${encodeURIComponent(token)}` }
    : {
        problem: '這個 QR code 過期了，請在電視上重新產生一個。',
      };
};
