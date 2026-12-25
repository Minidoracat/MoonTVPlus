import {
  claimQrLoginCode,
  createQrLoginSession,
  getQrLoginSession,
  markQrLoginScanned,
  qrLoginStore,
  saveQrLoginSession,
} from './store';

const newTV = async () => {
  const session = await createQrLoginSession();
  return session as typeof session & { code: string };
};
/** 現在沒有任何電視在用的號碼 */
const wrongCode = () => {
  const used = Array.from(qrLoginStore.values(), ({ code }) => code);
  return ['000000', '000001', '000002'].find(
    (code) => !used.includes(code)
  ) as string;
};

describe('用六位數字讓電視登入', () => {
  let user: string;
  let count = 0;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-25T12:00:00Z'));
    qrLoginStore.clear();
    user = `ming${(count += 1)}`;
  });
  afterEach(() => jest.useRealTimers());

  it('輸入對了就找到那台電視的票，電視也知道手機來了', async () => {
    const [tv, other] = [await newTV(), await newTV()];
    expect(tv.code).toMatch(/^\d{6}$/);
    expect(await claimQrLoginCode(tv.code, user)).toEqual({ token: tv.token });
    expect((await getQrLoginSession(tv.token))?.status).toBe('scanned');
    expect((await getQrLoginSession(other.token))?.status).toBe('pending');
  });

  it('快過期才掃到，也留一分鐘按確認；只延長一次', async () => {
    const tv = await newTV();
    const status = async () => (await getQrLoginSession(tv.token))?.status;
    jest.advanceTimersByTime(110_000);
    await markQrLoginScanned(tv.token);
    jest.advanceTimersByTime(50_000);
    expect(await status()).toBe('scanned');
    await markQrLoginScanned(tv.token);
    jest.advanceTimersByTime(10_000);
    expect(await status()).toBe('expired');
  });

  it('號碼不對時說還可以試幾次', async () => {
    await newTV();
    expect(await claimQrLoginCode(wrongCode(), user)).toEqual({ left: 4 });
    expect(await claimQrLoginCode(wrongCode(), user)).toEqual({ left: 3 });
  });

  it('過期的號碼不能用', async () => {
    const tv = await newTV();
    jest.advanceTimersByTime(120_000);
    expect(await claimQrLoginCode(tv.code, user)).toEqual({ left: 4 });
  });

  it.each(['confirmed', 'used', 'cancelled'] as const)(
    '票已經 %s 就不能再用',
    async (status) => {
      const tv = await newTV();
      await saveQrLoginSession({ ...tv, status });
      expect(await claimQrLoginCode(tv.code, user)).toEqual({ left: 4 });
    }
  );

  it('別的帳號輸入過的號碼當作不對；自己可以再輸入一次', async () => {
    const tv = await newTV();
    await claimQrLoginCode(tv.code, user);
    expect(await claimQrLoginCode(tv.code, `${user}-別人`)).toEqual({
      left: 4,
    });
    expect(await claimQrLoginCode(tv.code, user)).toEqual({ token: tv.token });
  });

  it('連續猜錯五次就擋，對的號碼也不收，滿十分鐘才能再試', async () => {
    const tv = await newTV();
    // 同時送五個也是各算一次
    await Promise.all(
      Array.from({ length: 5 }, () => claimQrLoginCode(wrongCode(), user))
    );
    expect(await claimQrLoginCode(tv.code, user)).toEqual({ waitSeconds: 600 });
    expect(await claimQrLoginCode(tv.code, `${user}-別人`)).toEqual({
      token: tv.token,
    });

    jest.advanceTimersByTime(600_000);
    const next = await newTV();
    expect(await claimQrLoginCode(next.code, user)).toEqual({
      token: next.token,
    });
  });

  it('中間猜對一次不會重新計算', async () => {
    const tv = await newTV();
    for (let i = 0; i < 4; i += 1) await claimQrLoginCode(wrongCode(), user);
    expect(await claimQrLoginCode(tv.code, user)).toEqual({ token: tv.token });
    expect(await claimQrLoginCode(wrongCode(), user)).toHaveProperty(
      'waitSeconds'
    );
  });

  it('同時太多台電視就只給 QR 碼', async () => {
    for (let i = 0; i < 200; i += 1) expect((await newTV()).code).toBeTruthy();
    expect((await newTV()).code).toBeUndefined();
  });
});
