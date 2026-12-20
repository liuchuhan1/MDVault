/**
 * 纯逻辑核心：仓库标记、命名校验、错误分类。
 * 该文件不依赖 Electron 或网络，可直接用 Node 做单元测试。
 */

/** 与 types/integration.ts 保持一致，但在此文件内自包含以便独立测试 */
export type CoreProviderId = 'github' | 'gitlab' | 'gitee';
export type CoreErrorCode =
  | 'AUTH_REQUIRED'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_NAME'
  | 'DUPLICATE_GROUP'
  | 'DUPLICATE_MARKER'
  | 'FOREIGN_REPO'
  | 'NETWORK'
  | 'UNKNOWN';

export const MARKER_FILE = '.mdvault.json';
export const MARKER_APP = 'MDVault';
export const MARKER_SCHEMA = 1 as const;
export const DESCRIPTION_PREFIX = '[MDVault]';

export interface MarkerLike {
  app?: unknown;
  schema?: unknown;
  groupId?: unknown;
  groupName?: unknown;
  repoFullName?: unknown;
  provider?: unknown;
  createdAt?: unknown;
}

export interface CoreRepoGroupLike {
  id: string;
  name: string;
}

/** 构造标记对象 */
export function createMarker(input: {
  groupId: string;
  groupName: string;
  repoFullName: string;
  provider: CoreProviderId;
  createdAt?: string;
}): {
  app: 'MDVault';
  schema: 1;
  groupId: string;
  groupName: string;
  repoFullName: string;
  provider: CoreProviderId;
  createdAt: string;
} {
  return {
    app: MARKER_APP,
    schema: MARKER_SCHEMA,
    groupId: input.groupId,
    groupName: input.groupName,
    repoFullName: input.repoFullName,
    provider: input.provider,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
}

/** 解析标记文本；格式错误返回 null */
export function parseMarker(text: string): MarkerLike | null {
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as MarkerLike;
  } catch {
    return null;
  }
}

export type MarkerVerdict =
  | { kind: 'absent' }
  | { kind: 'foreign' }
  | { kind: 'corrupt' }
  | { kind: 'version' }
  | { kind: 'valid'; groupId: string };

/**
 * 判定标记归属，用于防止误管理普通仓库或重复标记。
 * - absent: 没有标记文件（普通仓库，拒绝接管）
 * - foreign: 标记属于其它软件（拒绝接管）
 * - corrupt: 标记字段残缺（拒绝接管）
 * - version: 标记版本不兼容（拒绝接管）
 * - valid: 本软件标记，返回其 groupId
 */
export function validateMarker(marker: MarkerLike | null): MarkerVerdict {
  if (marker === null) return { kind: 'corrupt' };
  if (marker.app !== MARKER_APP) return { kind: 'foreign' };
  if (marker.schema !== MARKER_SCHEMA) return { kind: 'version' };
  if (
    typeof marker.groupId !== 'string' ||
    marker.groupId.length === 0 ||
    typeof marker.groupName !== 'string' ||
    typeof marker.repoFullName !== 'string' ||
    typeof marker.provider !== 'string' ||
    typeof marker.createdAt !== 'string'
  ) {
    return { kind: 'corrupt' };
  }
  return { kind: 'valid', groupId: marker.groupId };
}

/** 统一的仓库描述标记 */
export function buildDescription(userDescription: string | undefined, groupName: string): string {
  const base = (userDescription ?? '').trim() || `MDVault 笔记分组：${groupName}`;
  return `${DESCRIPTION_PREFIX} ${base}`;
}

/** 判断描述是否带本软件标记 */
export function isMarkedDescription(description: string | undefined): boolean {
  return typeof description === 'string' && description.trimStart().startsWith(DESCRIPTION_PREFIX);
}

/** 校验并规范化分组名称；非法返回 null */
export function normalizeGroupName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > 50) return null;
  if (/[\\/:*?"<>|]/.test(name)) return null;
  return name;
}

/** 将分组名转换为合法的仓库名（GitHub/GitLab/Gitee 通用：字母数字 . _ -） */
export function toRepoName(input: string): string | null {
  const name = normalizeGroupName(input);
  if (!name) return null;
  let slug = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .replace(/-{2,}/g, '-');
  if (!slug) slug = 'mdvault-notes';
  if (slug.length > 100) slug = slug.slice(0, 100).replace(/[-.]+$/g, '');
  return slug || 'mdvault-notes';
}

/** 分组重名检测（忽略自身） */
export function isDuplicateName(
  groups: CoreRepoGroupLike[],
  name: string,
  excludeId?: string,
): boolean {
  const normalized = name.trim().toLowerCase();
  return groups.some((group) => group.id !== excludeId && group.name.trim().toLowerCase() === normalized);
}

/** 为重复名称生成唯一候选，如 "工作笔记 (2)" */
export function uniqueGroupName(groups: CoreRepoGroupLike[], desired: string): string {
  const base = normalizeGroupName(desired) ?? '未命名分组';
  if (!isDuplicateName(groups, base)) return base;
  let index = 2;
  while (isDuplicateName(groups, `${base} (${index})`)) index += 1;
  return `${base} (${index})`;
}

/** HTTP 状态码 → 错误分类 + 用户可读提示 */
export function classifyHttpError(status: number, body?: string): { code: CoreErrorCode; message: string } {
  const detail = extractApiMessage(body);
  switch (status) {
    case 401:
      return { code: 'AUTH_REQUIRED', message: `令牌无效或已过期，请重新授权。${detail}` };
    case 403:
      return {
        code: 'PERMISSION_DENIED',
        message: `权限不足：令牌缺少创建仓库或邀请协作者的权限。${detail}`,
      };
    case 404:
      return { code: 'NOT_FOUND', message: `仓库或用户不存在，或令牌无权访问。${detail}` };
    case 409:
    case 422:
      if (/already exists|duplicate|已存在/i.test(detail)) {
        return { code: 'CONFLICT', message: `仓库名已被占用，请更换名称。${detail}` };
      }
      return { code: 'CONFLICT', message: `创建失败：请求冲突或参数不合法。${detail}` };
    case 429:
      return { code: 'RATE_LIMITED', message: '操作过于频繁，已触发平台限流，请稍后再试。' };
    default:
      if (status >= 500) return { code: 'NETWORK', message: `平台服务暂时不可用（HTTP ${status}），请稍后重试。` };
      return { code: 'UNKNOWN', message: `请求失败（HTTP ${status}）。${detail}` };
  }
}

/** 从平台返回的错误体中提取简短信息 */
export function extractApiMessage(body: string | undefined): string {
  if (!body) return '';
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const message = parsed.message ?? parsed.error_description ?? parsed.error ?? parsed.msg;
    if (typeof message === 'string') return `（${message.slice(0, 160)}）`;
    if (Array.isArray(message)) return `（${message.join('; ').slice(0, 160)}）`;
  } catch {
    /* 非 JSON 响应，取原文片段 */
  }
  return body.length > 0 ? `（${body.slice(0, 160)}）` : '';
}

/** 构造带凭据的克隆地址，用于私有仓库免密推送 */
export function makeCloneUrl(provider: string, repoFullName: string, token: string): string {
  const encoded = encodeURIComponent(token);
  switch (provider) {
    case 'github':
      return `https://x-access-token:${encoded}@github.com/${repoFullName}.git`;
    case 'gitlab':
      return `https://oauth2:${encoded}@gitlab.com/${repoFullName}.git`;
    case 'gitee':
      return `https://${encoded}@gitee.com/${repoFullName}.git`;
    default:
      throw new Error(`不支持的平台：${provider}`);
  }
}

/** 从克隆地址中移除凭据，用于安全展示 */
export function stripCredentials(url: string): string {
  return url.replace(/\/\/[^@/]+@/, '//');
}

/**
 * 更新仓库元数据（名称/描述）使用的 HTTP 方法。
 * GitHub 与 Gitee 官方 API 是 PATCH /repos/{owner}/{repo}；
 * GitLab 是 PUT /projects/:id。方法用错时 GitHub 会直接返回 404（端点不存在）。
 */
export function repoUpdateMethod(provider: CoreProviderId): 'PATCH' | 'PUT' {
  return provider === 'gitlab' ? 'PUT' : 'PATCH';
}

/**
 * 冲突副本文件名：原名-本地冲突副本-时间戳，与目录中已有文件重名时自动追加序号。
 * 「两者都保留」策略使用：本地版本另存副本，云端版本作为正式文件生效。
 */
export function conflictCopyName(original: string, taken: readonly string[], now: Date = new Date()): string {
  const dot = original.lastIndexOf('.');
  const base = dot > 0 ? original.slice(0, dot) : original;
  const ext = dot > 0 ? original.slice(dot) : '';
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}`;
  const lowerTaken = taken.map((item) => item.toLowerCase());
  let name = `${base}-本地冲突副本-${stamp}${ext}`;
  let index = 2;
  while (lowerTaken.includes(name.toLowerCase())) {
    name = `${base}-本地冲突副本-${stamp}-${index}${ext}`;
    index += 1;
  }
  return name;
}
