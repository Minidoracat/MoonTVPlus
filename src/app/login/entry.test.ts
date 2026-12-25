import {
  loginError,
  nameError,
  oidcError,
  registerError,
  safePath,
} from './entry';

describe('登入後要去的地方', () => {
  it('留下自己網站的網址', () => {
    expect(safePath('/play?id=1&title=a%26b#x')).toBe(
      '/play?id=1&title=a%26b#x'
    );
    expect(safePath(`${window.location.origin}/live`)).toBe('/live');
    // 編碼過的斜線只是路徑裡的字，不會變成別的網站
    expect(safePath('/%2Fevil.example/a')).toBe('/%2Fevil.example/a');
    expect(safePath('/%5Cevil.example/a')).toBe('/%5Cevil.example/a');
  });

  it.each([
    ['別的網站', 'https://evil.example/a'],
    ['沒有協定的別站', '//evil.example/a'],
    ['反斜線寫成的別站', '/\\evil.example/a'],
    ['夾了定位字元的別站', '/\t/evil.example/a'],
    ['自己網站後面接別站', `${window.location.origin}//evil.example/a`],
    [
      '自己網站後面用反斜線接別站',
      `${window.location.origin}/\\evil.example/a`,
    ],
    ['用點藏住的別站', '/.//evil.example/a'],
    ['用上一層藏住的別站', '/a/..//evil.example/a'],
    ['點也編碼過的別站', '/%2e//evil.example/a'],
    ['程式碼', 'javascript:alert(1)'],
    ['壞掉的網址', 'http://['],
    ['沒有給', null],
  ])('%s就回首頁', (_, target) => {
    expect(safePath(target)).toBe('/');
  });
});

describe('失敗原因', () => {
  it('停用、帳密不對、試太多次分開說', () => {
    expect(loginError(401, null, true).password).toContain('帳號或密碼不對');
    expect(loginError(401, null, false).password).toMatch(/^密碼不對/);
    expect(loginError(403, null, true).problem?.title).toContain('停用');
    expect(loginError(429, '610', true).problem?.text).toContain('11 分鐘');
    expect(loginError(429, null, true).problem?.text).toContain('1 分鐘');
    expect(loginError(502, null, true).problem?.title).toBe('網站出了問題');
  });

  it('伺服器給的原因不直接放到畫面上', () => {
    expect(oidcError('用户被封禁', '').title).toBe('這個帳號被停用了');
    expect(oidcError('<b>x</b>', '用 GitHub 登入').title).toBe(
      '「用 GitHub 登入」沒有成功'
    );
  });

  it('註冊的錯誤放到對的欄位', () => {
    expect(registerError(409, '用户名已存在').username).toBeTruthy();
    expect(registerError(409, '该OIDC账号已被注册').note).toBeTruthy();
    expect(registerError(400, '邀请码错误').invite).toBeTruthy();
    expect(registerError(500, '服务器未配置邀请码').note?.title).toBe(
      '網站出了問題'
    );
  });

  it('帳號規則和伺服器一樣', () => {
    expect(nameError('ab')).toBeTruthy();
    expect(nameError('小明小明')).toBeTruthy();
    expect(nameError('ming_01')).toBe('');
  });
});
