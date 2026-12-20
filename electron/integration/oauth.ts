import { net, shell } from 'electron';
import { getProvider } from './providers.ts';
import { classifyHttpError, extractApiMessage } from './core.ts';
import { resolveCurrentUser } from './http.ts';
import { setSession } from './credentials.ts';
import type { AuthSession, DeviceCode, ProviderId } from '../../types/integration';

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

/** 授权过程中的界面回调 */
export interface DeviceFlowCallbacks {
  /** 拿到设备验证码后回调（界面据此显示大号验证码与手动打开链接） */
  onUserCode?: (info: { userCode: string; verificationUri: string }) => void;
  /** 用户点击「取消授权」后置为 true，轮询循环随即终止 */
  isCancelled?: () => boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postForm(url: string, params: Record<string, string>): Promise<Response> {
  const body = new URLSearchParams(params);
  // Chromium 网络栈，跟随系统代理（Node fetch 直连在代理网络下会失败）
  return net.fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': 'MDVault',
    },
    body,
    signal: AbortSignal.timeout(20000),
  });
}

/** 请求设备码 */
async function requestDeviceCode(provider: ProviderId, clientId: string): Promise<DeviceCode> {
  const config = getProvider(provider);
  if (!config.capabilities.deviceFlow || !config.deviceUrl) {
    throw new Error(`${config.label} 不支持设备码授权，请改用 API Key 方式。`);
  }
  const response = await postForm(config.deviceUrl, {
    client_id: clientId,
    scope: config.capabilities.oauthScopes.join(' '),
  });
  const raw = await response.text();
  if (!response.ok) {
    const classified = classifyHttpError(response.status, raw);
    throw new Error(`发起授权失败：${classified.message}`);
  }
  try {
    const data = JSON.parse(raw) as DeviceCode;
    if (!data.device_code || !data.user_code || !data.verification_uri) {
      throw new Error('授权响应缺少必要字段。');
    }
    return data;
  } catch (error) {
    throw new Error(`授权响应解析失败：${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 运行完整设备码 OAuth 流程（调用系统默认浏览器完成授权）。
 *
 * 为什么用外部浏览器：设备码流程本就是「应用外授权」设计——默认浏览器里通常已登录
 * GitHub/GitLab 账号，用户只需粘贴验证码即可完成授权，无需在内置窗口重复登录；
 * 也避免了内置窗口的 Cookie 隔离与第三方登录兼容问题。
 *
 * 返回时会话已加密持久化。
 */
export async function runDeviceFlow(
  provider: ProviderId,
  clientId: string,
  onProgress: (message: string) => void,
  callbacks?: DeviceFlowCallbacks,
): Promise<AuthSession> {
  const config = getProvider(provider);
  const resolvedClientId = clientId.trim() || config.defaultClientId;
  if (!resolvedClientId) {
    throw new Error('请先填写 OAuth Client ID（在平台注册桌面应用后获得）。');
  }

  const cancelled = () => callbacks?.isCancelled?.() ?? false;

  const code = await requestDeviceCode(provider, resolvedClientId);
  callbacks?.onUserCode?.({ userCode: code.user_code, verificationUri: code.verification_uri });
  onProgress(`已打开系统默认浏览器，请在页面中输入验证码 ${code.user_code} 完成授权`);

  // 带上预填验证码的完整链接优先（GitHub 支持 user_code 参数直达）；失败时退回基础链接
  const target = code.verification_uri_complete || code.verification_uri;
  const opened = await shell
    .openExternal(target)
    .then(() => true)
    .catch(() => false);
  if (!opened) {
    onProgress(`无法自动打开浏览器，请手动访问 ${code.verification_uri}`);
  }

  const deadline = Date.now() + code.expires_in * 1000;
  let interval = Math.max(code.interval || 5, 3) * 1000;

  while (Date.now() < deadline) {
    if (cancelled()) throw new Error('已取消授权。');
    await sleep(interval);
    if (cancelled()) throw new Error('已取消授权。');

    const response = await postForm(config.tokenUrl, {
      client_id: resolvedClientId,
      device_code: code.device_code,
      grant_type: DEVICE_GRANT,
    });
    const raw = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      /* 部分平台返回非 JSON 错误 */
    }

    const token = data.access_token;
    if (typeof token === 'string' && token.length > 0) {
      onProgress('授权成功，正在获取账户信息…');
      const user = await resolveCurrentUser(provider, token);
      const session: AuthSession = {
        provider,
        token,
        tokenType: 'oauth',
        username: user.username,
        scopes: config.capabilities.oauthScopes,
        createdAt: Date.now(),
      };
      await setSession(session);
      return session;
    }

    const error = String(data.error ?? '');
    if (error === 'authorization_pending') continue;
    if (error === 'slow_down') {
      interval += 5000;
      continue;
    }
    if (error === 'expired_token') throw new Error('授权码已过期，请重新发起授权。');
    if (error === 'access_denied') throw new Error('你在浏览器中拒绝了授权。');
    if (!response.ok) {
      throw new Error(`授权失败：${classifyHttpError(response.status, raw).message}`);
    }
    if (error) throw new Error(`授权失败：${extractApiMessage(raw) || error}`);
  }
  throw new Error('授权超时，请重新发起授权。');
}
