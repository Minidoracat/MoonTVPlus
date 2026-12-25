import { NextRequest, NextResponse } from 'next/server';

import { modelGone } from '@/lib/ai-chat';
import type { NewProtocol } from '@/lib/ai-tool-agent';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { db } from '@/lib/db';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

interface TestBody {
  Protocol?: NewProtocol;
  ApiKey?: string;
  BaseURL?: string;
  Model?: string;
}

const PING = [{ role: 'user', content: 'Hi' }];

/** 網址拼法和 AI 問片真正送出時一樣，測試過了才等於能用 */
function pingRequest({ Protocol, ApiKey = '', BaseURL, Model }: TestBody) {
  const base = normalizeApiBaseUrl(BaseURL);
  const bearer = { Authorization: `Bearer ${ApiKey}` };
  if (Protocol === 'claude') {
    return {
      url: `${/\/v1$/i.test(base) ? base : `${base}/v1`}/messages`,
      headers: { 'x-api-key': ApiKey, 'anthropic-version': '2023-06-01' },
      body: { model: Model, messages: PING, max_tokens: 16 },
    };
  }
  if (Protocol === 'openai-responses') {
    return {
      url: `${base}/responses`,
      headers: bearer,
      body: { model: Model, input: PING, max_output_tokens: 16 },
    };
  }
  return {
    url: `${base}/chat/completions`,
    headers: bearer,
    body: { model: Model, messages: PING, max_tokens: 16, stream: false },
  };
}

/**
 * 測試 AI 模型連不連得上：用畫面上填的值送一次最小的請求，沒儲存也能測。
 * 只回成功或失敗的原因，不會把金鑰傳回畫面。
 */
export async function POST(request: NextRequest) {
  const username = getAuthInfoFromCookie(request)?.username;
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (username !== process.env.USERNAME) {
    const userInfo = await db.getUserInfoV2(username);
    if (!userInfo || userInfo.role !== 'admin' || userInfo.banned) {
      return NextResponse.json({ error: '權限不足' }, { status: 401 });
    }
  }

  const input = (await request.json()) as TestBody;
  if (!/^https?:\/\//i.test(normalizeApiBaseUrl(input.BaseURL))) {
    return NextResponse.json(
      { error: '網址要用 http:// 或 https:// 開頭' },
      { status: 400 }
    );
  }
  const { url, headers, body } = pingRequest(input);

  let error = '這個網址沒有回應，檢查網址對不對';
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
    const data = await response.json().catch(() => null);
    // 三種格式的回答分別放在這三個欄位
    const answer = data?.choices ?? data?.output ?? data?.content;
    if (response.ok && Array.isArray(answer)) {
      return NextResponse.json({ success: true });
    }
    if (response.status === 401 || response.status === 403) {
      error = '服務不接受這組金鑰';
    } else if (response.status === 404 || modelGone(JSON.stringify(data))) {
      error = '找不到這個網址或模型，檢查網址結尾和模型名稱';
    } else if (response.status === 429) {
      error = '服務說用太多次，或額度用完了';
    } else if (response.ok) {
      error = '這個網址有回應，但不是 AI 服務，檢查網址和格式';
    } else {
      error = `服務回應 ${response.status}`;
      const detail = data?.error?.message;
      if (typeof detail === 'string') {
        // 有些服務會把整組金鑰寫進錯誤訊息
        error += `：${detail
          .split(input.ApiKey || '\0')
          .join('（金鑰）')
          .slice(0, 200)}`;
      }
    }
  } catch {
    // 連不上或等太久，用上面那句
  }
  return NextResponse.json({ success: false, error }, { status: 502 });
}
