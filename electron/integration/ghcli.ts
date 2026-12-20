import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { resolveCurrentUser } from './http.ts';
import { setSession } from './credentials.ts';
import type { IntegrationResult, ProviderId } from '../../types/integration';

const execFileAsync = promisify(execFile);

/** 常见安装路径兜底（PATH 找不到时依次尝试） */
const GH_FALLBACK_PATHS =
  process.platform === 'win32'
    ? [
        'C:\\Program Files\\GitHub CLI\\gh.exe',
        'C:\\Program Files (x86)\\GitHub CLI\\gh.exe',
        `${process.env.LOCALAPPDATA}\\Programs\\GitHub CLI\\gh.exe`,
      ]
    : ['/usr/local/bin/gh', '/opt/homebrew/bin/gh', '/usr/bin/gh'];

async function findGhBinary(): Promise<string | null> {
  const candidates = ['gh', ...GH_FALLBACK_PATHS];
  for (const cmd of candidates) {
    if (cmd.includes('\\') || cmd.includes('/') ? existsSync(cmd) : true) {
      try {
        await execFileAsync(cmd, ['--version'], { timeout: 8000, windowsHide: true });
        return cmd;
      } catch {
        /* 尝试下一个 */
      }
    }
  }
  return null;
}

/** 检测本机 gh CLI 安装与登录状态（不返回任何凭据） */
export async function ghCliDetect(): Promise<IntegrationResult<{ installed: boolean; loggedIn: boolean }>> {
  const gh = await findGhBinary();
  if (!gh) {
    return { ok: true, message: '未安装 GitHub CLI', data: { installed: false, loggedIn: false } };
  }
  try {
    await execFileAsync(gh, ['auth', 'status', '--hostname', 'github.com'], { timeout: 10000, windowsHide: true });
    return { ok: true, message: '检测到 gh CLI 已登录', data: { installed: true, loggedIn: true } };
  } catch {
    return { ok: true, message: '检测到 gh CLI 未登录', data: { installed: true, loggedIn: false } };
  }
}

/**
 * 复用本机 gh CLI 的登录态：直接取 token 并验证，完成 MDVault 授权。
 * 全程不弹窗、不要求注册任何应用；token scope 由 gh 登录时的选择决定（默认含 repo）。
 */
export async function ghCliLogin(provider: ProviderId): Promise<IntegrationResult<{ username: string }>> {
  if (provider !== 'github') {
    return { ok: false, message: 'gh CLI 登录仅适用于 GitHub 平台。', code: 'UNKNOWN' };
  }
  const gh = await findGhBinary();
  if (!gh) {
    return {
      ok: false,
      message: '未检测到 GitHub CLI（gh）。请先安装并执行 gh auth login，或改用设备码授权。',
      code: 'NOT_FOUND',
    };
  }
  // 确认已登录（未登录时 gh auth token 会失败）
  try {
    await execFileAsync(gh, ['auth', 'status', '--hostname', 'github.com'], { timeout: 10000, windowsHide: true });
  } catch {
    return {
      ok: false,
      message: 'gh CLI 未登录。请在终端执行 gh auth login 完成登录后重试，或改用设备码授权。',
      code: 'AUTH_REQUIRED',
    };
  }
  let token = '';
  try {
    const { stdout } = await execFileAsync(gh, ['auth', 'token', '--hostname', 'github.com'], {
      timeout: 10000,
      windowsHide: true,
      maxBuffer: 1024 * 64,
    });
    token = stdout.trim();
  } catch (error) {
    return {
      ok: false,
      message: `读取 gh CLI 凭据失败：${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
      code: 'UNKNOWN',
    };
  }
  if (!token) {
    return { ok: false, message: 'gh CLI 未返回令牌，请重新执行 gh auth login。', code: 'AUTH_REQUIRED' };
  }
  // 用 GitHub API 验证 token 有效性并取用户名
  let username: string;
  try {
    const user = await resolveCurrentUser('github', token);
    username = user.username;
  } catch (error) {
    return {
      ok: false,
      message: `gh CLI 令牌验证失败：${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
      code: 'AUTH_REQUIRED',
    };
  }
  await setSession({
    provider: 'github',
    token,
    tokenType: 'oauth',
    username,
    scopes: ['repo', 'read:user'],
    createdAt: Date.now(),
  });
  return { ok: true, message: `已复用本机 gh CLI 登录态（账号 ${username}），无需注册任何应用。`, data: { username } };
}
