import { net } from 'electron';
import { classifyHttpError, parseMarker, repoUpdateMethod } from './core.ts';
import type { MarkerLike } from './core.ts';
import { getProvider } from './providers.ts';
import type { Collaborator, ErrorCode, PlatformUser, ProviderId } from '../../types/integration';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly raw: string,
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: Record<string, unknown>;
  query?: Record<string, string>;
}

/** 统一的平台 API 请求：处理认证注入、序列化与错误分类 */
async function apiRequest<T>(
  provider: ProviderId,
  token: string,
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const config = getProvider(provider);
  const url = new URL(`${config.apiBase}${endpoint}`);
  const query = { ...(options.query ?? {}) };
  if (provider === 'gitee') query.access_token = token;
  Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'MDVault',
  };
  if (provider !== 'gitee') headers.Authorization = `Bearer ${token}`;
  if (options.body) headers['Content-Type'] = 'application/json';

  // 用 Chromium 网络栈（跟随系统代理）而非 Node fetch（直连不走代理），
  // 避免代理网络环境下平台 API 全部失败；网络类错误自动重试 2 次
  let response: Response | undefined;
  let lastDetail = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      response = await net.fetch(url.toString(), {
        method: options.method ?? 'GET',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(20000),
      });
      break;
    } catch (error) {
      lastDetail = error instanceof Error ? error.message : String(error);
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 900));
    }
  }
  if (!response) {
    throw new ApiError(0, lastDetail, 'NETWORK', `网络请求失败：${lastDetail}`);
  }

  const raw = await response.text();
  if (!response.ok) {
    const classified = classifyHttpError(response.status, raw);
    throw new ApiError(response.status, raw, classified.code, classified.message);
  }
  if (!raw) return undefined as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new ApiError(response.status, raw, 'UNKNOWN', '平台返回了无法解析的响应。');
  }
}

/** 获取当前授权用户 */
export async function resolveCurrentUser(
  provider: ProviderId,
  token: string,
): Promise<PlatformUser> {
  const data = await apiRequest<Record<string, unknown>>(provider, token, '/user');
  const username = String(data.login ?? data.username ?? '');
  if (!username) throw new ApiError(200, '', 'UNKNOWN', '无法识别当前用户，请检查令牌权限。');
  return {
    id: String(data.id ?? username),
    username,
    name: typeof data.name === 'string' ? data.name : undefined,
    avatarUrl: typeof data.avatar_url === 'string' ? data.avatar_url : undefined,
  };
}

/** 仓库摘要（扫描用） */
export interface RepoSummary {
  fullName: string;
  defaultBranch: string;
  updatedAt: string;
}

/** 列出当前账号拥有的私有仓库（单页 100 个，足够个人笔记库使用） */
export async function listOwnedPrivateRepos(
  provider: ProviderId,
  token: string,
): Promise<RepoSummary[]> {
  switch (provider) {
    case 'github': {
      const data = await apiRequest<Record<string, unknown>[]>(provider, token, '/user/repos', {
        query: { visibility: 'private', affiliation: 'owner', per_page: '100', sort: 'updated' },
      });
      return (Array.isArray(data) ? data : [])
        .map((repo) => ({
          fullName: String(repo.full_name ?? ''),
          defaultBranch: String(repo.default_branch ?? 'main'),
          updatedAt: String(repo.updated_at ?? ''),
        }))
        .filter((repo) => repo.fullName);
    }
    case 'gitlab': {
      const data = await apiRequest<Record<string, unknown>[]>(provider, token, '/projects', {
        query: { owned: 'true', visibility: 'private', per_page: '100', order_by: 'last_activity_at' },
      });
      return (Array.isArray(data) ? data : [])
        .map((repo) => ({
          fullName: String(repo.path_with_namespace ?? ''),
          defaultBranch: String(repo.default_branch ?? 'main'),
          updatedAt: String(repo.last_activity_at ?? ''),
        }))
        .filter((repo) => repo.fullName);
    }
    case 'gitee': {
      const data = await apiRequest<Record<string, unknown>[]>(provider, token, '/user/repos', {
        query: { visibility: 'private', affiliation: 'owner', per_page: '100', sort: 'updated' },
      });
      return (Array.isArray(data) ? data : [])
        .map((repo) => ({
          fullName: String(repo.full_name ?? ''),
          defaultBranch: String(repo.default_branch ?? 'master'),
          updatedAt: String(repo.updated_at ?? ''),
        }))
        .filter((repo) => repo.fullName);
    }
  }
}

/** 读取仓库根目录的 .mdvault.json 标记；仓库无标记（404）或内容异常时返回 null */
export async function fetchRepoMarker(
  provider: ProviderId,
  token: string,
  fullName: string,
  ref: string,
): Promise<MarkerLike | null> {
  try {
    switch (provider) {
      case 'github':
      case 'gitee': {
        const data = await apiRequest<Record<string, unknown>>(
          provider,
          token,
          `/repos/${fullName}/contents/.mdvault.json`,
          { query: { ref } },
        );
        const content = String(data.content ?? '');
        if (!content) return null;
        const encoding = String(data.encoding ?? 'base64');
        const text = encoding === 'base64' ? Buffer.from(content, 'base64').toString('utf-8') : content;
        return parseMarker(text);
      }
      case 'gitlab': {
        const project = encodeURIComponent(fullName);
        const filePath = encodeURIComponent('.mdvault.json');
        const data = await apiRequest<unknown>(
          provider,
          token,
          `/projects/${project}/repository/files/${filePath}/raw`,
          { query: { ref } },
        );
        // apiRequest 会 JSON.parse 原始响应：标记文件本身就是 JSON，正常返回对象
        return typeof data === 'object' && data !== null ? (data as MarkerLike) : null;
      }
    }
  } catch {
    return null; // 无标记或读取失败 → 视为非 MDVault 仓库
  }
}

/** 创建私有仓库，返回仓库全名与网页地址 */
export async function createPrivateRepo(
  provider: ProviderId,
  token: string,
  input: { name: string; description: string },
): Promise<{ fullName: string; webUrl: string }> {
  switch (provider) {
    case 'github': {
      const data = await apiRequest<Record<string, unknown>>(provider, token, '/user/repos', {
        method: 'POST',
        body: { name: input.name, private: true, description: input.description, auto_init: false },
      });
      return {
        fullName: String(data.full_name ?? ''),
        webUrl: String(data.html_url ?? ''),
      };
    }
    case 'gitlab': {
      const data = await apiRequest<Record<string, unknown>>(provider, token, '/projects', {
        method: 'POST',
        body: {
          name: input.name,
          visibility: 'private',
          description: input.description,
          initialize_with_readme: false,
        },
      });
      return {
        fullName: String(data.path_with_namespace ?? ''),
        webUrl: String(data.web_url ?? ''),
      };
    }
    case 'gitee': {
      const data = await apiRequest<Record<string, unknown>>(provider, token, '/user/repos', {
        method: 'POST',
        body: { name: input.name, private: true, description: input.description },
      });
      return {
        fullName: String(data.full_name ?? ''),
        webUrl: String(data.html_url ?? ''),
      };
    }
  }
}

/** 重命名仓库并更新描述 */
export async function renameRepo(
  provider: ProviderId,
  token: string,
  repoFullName: string,
  newName: string,
  description: string,
): Promise<{ fullName: string; webUrl: string }> {
  let endpoint: string;
  let body: Record<string, unknown>;

  switch (provider) {
    case 'github':
      endpoint = `/repos/${repoFullName}`;
      body = { name: newName, description };
      break;
    case 'gitlab':
      endpoint = `/projects/${encodeURIComponent(repoFullName)}`;
      body = { name: newName, description };
      break;
    case 'gitee':
      endpoint = `/repos/${repoFullName}`;
      body = { name: newName, description, access_token: token };
      break;
  }

  // 代理/劫持设备偶发对修改类请求返回假 404（上游连接失败时代理吐自己的 404 页面）。
  // GitHub 官方 404 的 JSON 含 "docs.github.com" 特征，据此区分：
  // 官方 404 → GET 探测复核（可达/网络错误都重试，同样 404 才是真无权限）；
  // 非官方特征（HTML 等）→ 代理劫持，直接重试。
  // 注意方法必须正确：GitHub/Gitee 是 PATCH，GitLab 是 PUT——
  // GitHub 对不存在的"方法+路径"组合同样返回 404，方法错误会被误判为无权限。
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const data = await apiRequest<Record<string, unknown>>(provider, token, endpoint, {
        method: repoUpdateMethod(provider),
        body,
      });
      return {
        fullName: String(data.full_name ?? data.path_with_namespace ?? `${repoFullName.split('/')[0]}/${newName}`),
        webUrl: String(data.html_url ?? data.web_url ?? ''),
      };
    } catch (error) {
      lastError = error;
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      const officialNotFound = error.raw.includes('docs.github.com');
      if (officialNotFound) {
        const probe = await apiRequest(provider, token, endpoint)
          .then(() => 'reachable' as const)
          .catch((probeError) =>
            probeError instanceof ApiError && probeError.status === 404 ? 'missing' as const : 'network' as const,
          );
        if (probe === 'missing') throw error; // 令牌真无权限或仓库不存在
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  throw lastError;
}

/** 搜索平台用户，用于分享 */
export async function searchUsers(
  provider: ProviderId,
  token: string,
  keyword: string,
): Promise<PlatformUser[]> {
  const query = encodeURIComponent(keyword.trim());
  let endpoint: string;
  switch (provider) {
    case 'github':
      endpoint = `/search/users?q=${query}`;
      break;
    case 'gitlab':
      endpoint = `/users?search=${query}&per_page=20`;
      break;
    case 'gitee':
      endpoint = `/users/search?q=${query}`;
      break;
  }
  const data = await apiRequest<unknown>(provider, token, endpoint);
  const items: Record<string, unknown>[] = Array.isArray(data)
    ? (data as Record<string, unknown>[])
    : Array.isArray((data as { items?: unknown }).items)
      ? ((data as { items: Record<string, unknown>[] }).items)
      : [];
  return items.slice(0, 20).map((item) => ({
    id: String(item.id ?? ''),
    username: String(item.login ?? item.username ?? ''),
    name: typeof item.name === 'string' ? item.name : undefined,
    avatarUrl: typeof item.avatar_url === 'string' ? item.avatar_url : undefined,
  }));
}

/** 添加协作者（分享分组） */
export async function addCollaborator(
  provider: ProviderId,
  token: string,
  repoFullName: string,
  username: string,
  permission: 'read' | 'write',
): Promise<void> {
  switch (provider) {
    case 'github':
      await apiRequest(provider, token, `/repos/${repoFullName}/collaborators/${encodeURIComponent(username)}`, {
        method: 'PUT',
        body: { permission: permission === 'write' ? 'push' : 'pull' },
      });
      return;
    case 'gitlab': {
      const users = await searchUsers(provider, token, username);
      const target = users.find((user) => user.username.toLowerCase() === username.toLowerCase()) ?? users[0];
      if (!target) throw new ApiError(404, '', 'NOT_FOUND', `找不到用户「${username}」。`);
      await apiRequest(provider, token, `/projects/${encodeURIComponent(repoFullName)}/members`, {
        method: 'POST',
        body: { user_id: target.id, access_level: permission === 'write' ? 30 : 20 },
      });
      return;
    }
    case 'gitee':
      await apiRequest(provider, token, `/repos/${repoFullName}/collaborators`, {
        method: 'POST',
        body: { username, permission: permission === 'write' ? 'push' : 'pull' },
      });
      return;
  }
}

/** 列出协作者 */
export async function listCollaborators(
  provider: ProviderId,
  token: string,
  repoFullName: string,
): Promise<Collaborator[]> {
  let endpoint: string;
  switch (provider) {
    case 'github':
      endpoint = `/repos/${repoFullName}/collaborators`;
      break;
    case 'gitlab':
      endpoint = `/projects/${encodeURIComponent(repoFullName)}/members`;
      break;
    case 'gitee':
      endpoint = `/repos/${repoFullName}/collaborators`;
      break;
  }
  const data = await apiRequest<unknown[]>(provider, token, endpoint);
  return (Array.isArray(data) ? data : []).map((item) => {
    const entry = item as Record<string, unknown>;
    let permission = 'read';
    if (provider === 'github') {
      const permissions = entry.permissions as Record<string, boolean> | undefined;
      if (permissions?.push || permissions?.admin) permission = 'write';
    } else if (provider === 'gitlab') {
      permission = Number(entry.access_level) >= 30 ? 'write' : 'read';
    } else if (provider === 'gitee') {
      permission = entry.permission === 'push' ? 'write' : 'read';
    }
    return {
      username: String(entry.login ?? entry.username ?? ''),
      permission,
    };
  });
}
