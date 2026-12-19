import { BrowserWindow } from 'electron';
import { getProvider } from './providers.ts';
import { classifyHttpError, extractApiMessage } from './core.ts';
import { resolveCurrentUser } from './http.ts';
import { setSession } from './credentials.ts';
import type { AuthSession, DeviceCode, ProviderId } from '../../types/integration';

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postForm(url: string, params: Record<string, string>): Promise<Response> {
  const body = new URLSearchParams(params);
  return fetch(url, {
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

/** 弹出授权窗口，展示验证码与授权地址 */
function openAuthorizationWindow(code: DeviceCode, onClose: () => void): BrowserWindow {
  const window = new BrowserWindow({
    width: 560,
    height: 760,
    title: `授权 MDVault · 代码 ${code.user_code}`,
    autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  window.setMenu(null);
  window.on('closed', onClose);
  window.loadURL(code.verification_uri_complete || code.verification_uri).catch(() => {
    /* 网络异常时用户仍可手动复制验证码 */
  });
  return window;
}

/**
 * 运行完整设备码 OAuth 流程。
 * 返回时会话已加密持久化；窗口由本函数负责关闭。
 */
export async function runDeviceFlow(
  provider: ProviderId,
  clientId: string,
  onProgress: (message: string) => void,
): Promise<AuthSession> {
  const config = getProvider(provider);
  const resolvedClientId = clientId.trim() || config.defaultClientId;
  if (!resolvedClientId) {
    throw new Error('请先填写 OAuth Client ID（在平台注册桌面应用后获得）。');
  }

  const code = await requestDeviceCode(provider, resolvedClientId);
  let authWindow: BrowserWindow | null = null;
  let userClosed = false;
  onProgress(`请在弹窗中输入验证码 ${code.user_code} 完成授权`);
  authWindow = openAuthorizationWindow(code, () => {
    userClosed = true;
  });

  const deadline = Date.now() + code.expires_in * 1000;
  let interval = Math.max(code.interval || 5, 3) * 1000;

  try {
    while (Date.now() < deadline) {
      if (userClosed || authWindow?.isDestroyed()) {
        throw new Error('授权窗口已关闭，授权取消。');
      }
      await sleep(interval);
      if (userClosed || authWindow?.isDestroyed()) {
        throw new Error('授权窗口已关闭，授权取消。');
      }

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
      if (error === 'access_denied') throw new Error('用户拒绝了授权。');
      if (!response.ok) {
        throw new Error(`授权失败：${classifyHttpError(response.status, raw).message}`);
      }
      if (error) throw new Error(`授权失败：${extractApiMessage(raw) || error}`);
    }
    throw new Error('授权超时，请重新发起授权。');
  } finally {
    if (authWindow && !authWindow.isDestroyed()) authWindow.close();
  }
}
