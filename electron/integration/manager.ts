import fs from 'node:fs/promises';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { applyActiveDirectory, getConfig, saveConfig } from '../fileManager.ts';
import { getProvider } from './providers.ts';
import {
  ApiError,
  addCollaborator,
  createPrivateRepo,
  fetchRepoMarker,
  listCollaborators,
  listOwnedPrivateRepos,
  renameRepo,
  resolveCurrentUser,
  searchUsers,
} from './http.ts';
import { clearSession, getSession, hasSession, setSession } from './credentials.ts';
import {
  MARKER_FILE,
  buildDescription,
  createMarker,
  isDuplicateName,
  makeCloneUrl,
  normalizeGroupName,
  parseMarker,
  stripCredentials,
  toRepoName,
  uniqueGroupName,
  validateMarker,
} from './core.ts';
import type {
  AuthType,
  Collaborator,
  CreateGroupInput,
  ErrorCode,
  GroupView,
  IntegrationResult,
  MarkedRepoInfo,
  PlatformUser,
  ProviderId,
  RepoGroup,
  ShareResult,
} from '../../types/integration';

export class IntegrationError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'IntegrationError';
  }
}

function fail(code: ErrorCode, message: string): never {
  throw new IntegrationError(code, message);
}

function toResult<T>(error: unknown): IntegrationResult<T> {
  if (error instanceof IntegrationError) {
    return { ok: false, code: error.code, message: error.message };
  }
  if (error instanceof ApiError) {
    return { ok: false, code: error.code, message: error.message };
  }
  return { ok: false, code: 'UNKNOWN', message: error instanceof Error ? error.message : String(error) };
}

function success<T>(message: string, data?: T): IntegrationResult<T> {
  return { ok: true, message, data };
}

async function resolveToken(provider: ProviderId, authType: AuthType, provided?: string): Promise<string> {
  if (provided?.trim()) return provided.trim();
  const session = await getSession(provider);
  if (!session) {
    fail('AUTH_REQUIRED', authType === 'oauth' ? '请先完成 OAuth 授权。' : '请先配置 API Key。');
  }
  return session.token;
}

function findGroup(groupId: string): RepoGroup {
  const group = getConfig().groups.find((item) => item.id === groupId);
  if (!group) fail('NOT_FOUND', '找不到该分组，可能已被移除。');
  return group;
}

function newGroupId(): string {
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 读取分组目录下的标记（不存在返回 null） */
export async function readGroupMarker(localPath: string): Promise<ReturnType<typeof parseMarker>> {
  try {
    const text = await fs.readFile(path.join(localPath, MARKER_FILE), 'utf-8');
    return parseMarker(text);
  } catch {
    return null;
  }
}

/** 分组列表（脱敏，附带授权状态） */
export async function listGroups(): Promise<IntegrationResult<GroupView[]>> {
  try {
    const config = getConfig();
    const views: GroupView[] = await Promise.all(
      config.groups.map(async (group) => ({
        id: group.id,
        name: group.name,
        provider: group.provider,
        repoFullName: group.repoFullName,
        repoUrl: stripCredentials(group.repoUrl),
        webUrl: group.webUrl,
        branch: group.branch,
        authType: group.authType,
        createdAt: group.createdAt,
        active: config.activeGroupId === group.id,
        authorized: await hasSession(group.provider),
      })),
    );
    return success('', views);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * 扫描当前账号拥有的私有仓库，找出带 MDVault 标记的仓库供直接同步为分组。
 * 每个仓库并行读取 .mdvault.json 标记，无标记或标记异常的仓库被忽略。
 */
export async function scanMarkedGroups(
  provider: ProviderId,
  authType: AuthType,
): Promise<IntegrationResult<MarkedRepoInfo[]>> {
  try {
    const token = await resolveToken(provider, authType);
    const repos = await listOwnedPrivateRepos(provider, token);
    const checks = await Promise.all(
      repos.map(async (repo): Promise<MarkedRepoInfo | null> => {
        try {
          const marker = await fetchRepoMarker(provider, token, repo.fullName, repo.defaultBranch);
          if (!marker || validateMarker(marker).kind !== 'valid') return null;
          return {
            repoFullName: repo.fullName,
            groupName: typeof marker.groupName === 'string' ? marker.groupName : undefined,
            updatedAt: repo.updatedAt,
          };
        } catch {
          return null;
        }
      }),
    );
    const marked = checks.filter((item): item is MarkedRepoInfo => item !== null);
    marked.sort((a, b) => (a.groupName ?? a.repoFullName).localeCompare(b.groupName ?? b.repoFullName));
    return { ok: true, message: `扫描完成：发现 ${marked.length} 个 MDVault 专属仓库`, data: marked };
  } catch (error) {
    return toResult(error);
  }
}

/**
 * 创建分组：校验 → 授权 → 创建私有仓库 → 初始化本地仓库并写入标记 → 保存配置。
 * 任何一步失败都不会把半成品分组写入配置。
 */
export async function createGroup(input: CreateGroupInput): Promise<IntegrationResult<RepoGroup>> {
  try {
    const config = getConfig();
    const provider = getProvider(input.provider);

    // 名称留空时默认「工作笔记」（重名自动追加序号）；显式填名仍走严格重名校验
    const requested = normalizeGroupName(input.groupName);
    let groupName: string;
    if (requested) {
      if (isDuplicateName(config.groups, requested)) {
        fail('DUPLICATE_GROUP', `已存在名为「${requested}」的分组，请换一个名称。`);
      }
      groupName = requested;
    } else {
      groupName = uniqueGroupName(config.groups, '工作笔记');
    }
    const repoName = toRepoName(input.repoName || groupName);
    if (!repoName) fail('INVALID_NAME', '仓库名称不合法，请使用字母、数字、点、下划线或连字符。');

    if (input.authType === 'oauth' && !provider.capabilities.oauthCreateRepo) {
      fail(
        'PERMISSION_DENIED',
        `${provider.label} 的 OAuth 授权暂不支持自动创建私有仓库，请改用 API Key 方式。`,
      );
    }

    const token = await resolveToken(input.provider, input.authType, input.token);
    const user = await resolveCurrentUser(input.provider, token);

    const description = buildDescription(input.description, groupName);
    let created: { fullName: string; webUrl: string };
    try {
      created = await createPrivateRepo(input.provider, token, { name: repoName, description });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        const candidate = `${repoName}-${Math.random().toString(36).slice(2, 6)}`;
        try {
          created = await createPrivateRepo(input.provider, token, { name: candidate, description });
        } catch {
          throw error;
        }
      } else {
        throw error;
      }
    }
    if (!created.fullName) fail('UNKNOWN', '仓库已创建，但平台未返回仓库标识，请到平台确认后手动处理。');

    if (config.groups.some((group) => group.repoFullName.toLowerCase() === created.fullName.toLowerCase())) {
      fail('DUPLICATE_MARKER', '该仓库已被本软件其它分组占用，拒绝重复绑定。');
    }

    const groupId = newGroupId();
    const localDir = path.join('groups', groupId);
    const localPath = path.join(config.storageDir, localDir);
    await fs.mkdir(localPath, { recursive: true });

    const marker = createMarker({
      groupId,
      groupName,
      repoFullName: created.fullName,
      provider: input.provider,
    });
    const cloneUrl = makeCloneUrl(input.provider, created.fullName, token);
    const branch = config.gitBranch || 'main';

    const client = simpleGit({ baseDir: localPath });
    await client.raw('init', '-b', branch);
    await client.addRemote('origin', cloneUrl);
    await client.addConfig('user.name', config.authorName || 'MDVault', false, 'local');
    await client.addConfig('user.email', config.authorEmail || 'mdvault@local', false, 'local');
    await fs.writeFile(path.join(localPath, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`, 'utf-8');
    await fs.writeFile(
      path.join(localPath, 'README.md'),
      `# ${groupName}\n\n该仓库由 MDVault 创建，标记文件 \`${MARKER_FILE}\` 请勿删除。\n`,
      'utf-8',
    );
    await client.add('-A');
    await client.commit('初始化 MDVault 笔记分组');
    await client.push('origin', branch, { '--set-upstream': null });

    if (input.authType === 'pat') {
      await setSession({
        provider: input.provider,
        token,
        tokenType: 'pat',
        username: user.username,
        scopes: provider.capabilities.patScopes,
        createdAt: Date.now(),
      });
    }

    const group: RepoGroup = {
      id: groupId,
      name: groupName,
      provider: input.provider,
      repoFullName: created.fullName,
      repoUrl: cloneUrl,
      webUrl: created.webUrl,
      localDir,
      branch,
      authType: input.authType,
      createdAt: Date.now(),
      marker,
    };

    await saveConfig({
      ...config,
      groups: [...config.groups, group],
      activeGroupId: group.id,
      gitRepoUrl: stripCredentials(cloneUrl),
      gitBranch: branch,
    });
    applyActiveDirectory();

    return success(`已创建分组「${groupName}」及私有仓库 ${created.fullName}。`, group);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * 导入已有的 MDVault 专用仓库作为分组。
 * 通过标记严格校验，拒绝接管普通仓库、外来标记、残缺标记和重复标记。
 */
export async function importGroup(input: {
  provider: ProviderId;
  repoFullName: string;
  authType: AuthType;
  token?: string;
}): Promise<IntegrationResult<RepoGroup>> {
  try {
    const config = getConfig();
    const provider = getProvider(input.provider);
    const fullName = input.repoFullName.trim();
    if (!/^[^/\s]+\/[^/\s]+$/.test(fullName)) fail('INVALID_NAME', '仓库标识格式应为 owner/repo。');
    if (config.groups.some((group) => group.repoFullName.toLowerCase() === fullName.toLowerCase())) {
      fail('DUPLICATE_GROUP', '该仓库已被本软件分组绑定。');
    }

    const token = await resolveToken(input.provider, input.authType, input.token);
    const groupId = newGroupId();
    const localDir = path.join('groups', groupId);
    const localPath = path.join(config.storageDir, localDir);
    await fs.mkdir(localPath, { recursive: true });
    const cloneUrl = makeCloneUrl(input.provider, fullName, token);

    try {
      // 完整克隆（不带 --depth），否则日后三方合并找不到共同祖先，冲突无法自动处理
      await simpleGit().clone(cloneUrl, localPath);
    } catch (error) {
      await fs.rm(localPath, { recursive: true, force: true }).catch(() => undefined);
      const detail = error instanceof Error ? error.message : String(error);
      if (/not found|repository not found|403|authentication/i.test(detail)) {
        fail('PERMISSION_DENIED', '无法克隆仓库：不存在或令牌权限不足。');
      }
      fail('NETWORK', `克隆失败：${detail.slice(0, 200)}`);
    }

    const marker = await readGroupMarker(localPath);
    const verdict = validateMarker(marker);
    if (verdict.kind !== 'valid') {
      await fs.rm(localPath, { recursive: true, force: true }).catch(() => undefined);
      const messages: Record<string, string> = {
        absent: '该仓库没有 MDVault 标记，可能是普通仓库，已拒绝接管。',
        foreign: '该仓库带有其它软件的标记，已拒绝接管。',
        corrupt: '该仓库的 MDVault 标记残缺或格式错误，已拒绝接管。',
        version: '该仓库的标记版本不兼容，请升级 MDVault。',
      };
      fail('FOREIGN_REPO', messages[verdict.kind]);
    }
    if (config.groups.some((group) => group.marker.groupId === verdict.groupId)) {
      await fs.rm(localPath, { recursive: true, force: true }).catch(() => undefined);
      fail('DUPLICATE_MARKER', '该仓库的标记已在本软件中登记，拒绝重复导入。');
    }

    const group: RepoGroup = {
      id: groupId,
      name: uniqueGroupName(config.groups, marker?.groupName as string ?? '导入的分组'),
      provider: input.provider,
      repoFullName: fullName,
      repoUrl: cloneUrl,
      webUrl: `https://${provider.cloneHost}/${fullName}`,
      localDir,
      branch: config.gitBranch || 'main',
      authType: input.authType,
      createdAt: Date.now(),
      marker: marker as RepoGroup['marker'],
    };

    await saveConfig({
      ...config,
      groups: [...config.groups, group],
      activeGroupId: group.id,
      gitRepoUrl: stripCredentials(cloneUrl),
    });
    applyActiveDirectory();
    return success(`已导入分组「${group.name}」。`, group);
  } catch (error) {
    return toResult(error);
  }
}

/** 切换到指定分组；groupId 为 null 时回到根目录本地模式 */
export async function activateGroup(groupId: string | null): Promise<IntegrationResult> {
  try {
    const config = getConfig();
    if (groupId !== null && !config.groups.some((group) => group.id === groupId)) {
      fail('NOT_FOUND', '分组不存在。');
    }
    const target = config.groups.find((group) => group.id === groupId);
    await saveConfig({
      ...config,
      activeGroupId: groupId,
      gitRepoUrl: target ? stripCredentials(target.repoUrl) : '',
      gitBranch: target?.branch ?? config.gitBranch,
    });
    applyActiveDirectory();
    return success(groupId ? `已切换至分组「${target?.name}」。` : '已切换到本地模式。');
  } catch (error) {
    return toResult(error);
  }
}

/**
 * 把分组标记文件（.mdvault.json）的改动提交并推送到远端仓库。
 * 只暂存标记文件本身，不夹带未保存的笔记改动；推送失败时先变基重试一次。
 */
async function commitAndPushMarker(group: RepoGroup, message: string): Promise<void> {
  const config = getConfig();
  const localPath = path.join(config.storageDir, group.localDir);
  const client = simpleGit({ baseDir: localPath });
  await client.addConfig('user.name', config.authorName || 'MDVault', false, 'local');
  await client.addConfig('user.email', config.authorEmail || 'mdvault@local', false, 'local');
  await client.add(MARKER_FILE);
  const staged = (await client.raw('diff', '--cached', '--name-only')).trim();
  if (!staged) return; // 标记内容无变化，无需提交
  await client.commit(message);
  try {
    await client.push('origin', group.branch);
  } catch {
    // 远端可能有新提交（另一台设备同步过），先变基再推一次
    await client.pull('origin', group.branch, { '--rebase': null });
    await client.push('origin', group.branch);
  }
}

/** 重命名分组（同时更新本地标记、远端仓库标记提交与远端描述） */
export async function renameGroup(groupId: string, newName: string): Promise<IntegrationResult> {
  try {
    const config = getConfig();
    const group = findGroup(groupId);
    const name = normalizeGroupName(newName);
    if (!name) fail('INVALID_NAME', '分组名称不合法。');
    if (isDuplicateName(config.groups, name, groupId)) {
      fail('DUPLICATE_GROUP', `已存在名为「${name}」的分组。`);
    }

    const marker = createMarker({
      groupId: group.id,
      groupName: name,
      repoFullName: group.repoFullName,
      provider: group.provider,
      createdAt: group.marker.createdAt,
    });
    const localPath = path.join(config.storageDir, group.localDir);
    await fs.writeFile(path.join(localPath, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`, 'utf-8');

    const warnings: string[] = [];

    // ① 远端仓库内的 .mdvault.json 也要更新：提交并推送标记文件
    try {
      await commitAndPushMarker(group, `重命名分组：${group.marker.groupName} → ${name}`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      warnings.push(`远端标记推送失败：${detail}；本地标记已改，下次同步该分组时会自动提交推送`);
    }

    // ② 更新远端仓库描述
    try {
      const token = await resolveToken(group.provider, group.authType);
      await renameRepo(
        group.provider,
        token,
        group.repoFullName,
        group.repoFullName.split('/')[1],
        buildDescription(undefined, name),
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      warnings.push(`远端描述更新失败：${detail}`);
    }

    await saveConfig({
      ...config,
      groups: config.groups.map((item) => (item.id === groupId ? { ...item, name, marker } : item)),
    });
    const suffix = warnings.length ? `（${warnings.join('；')}）` : '（远端标记与描述已同步）';
    return success(`分组已重命名为「${name}」${suffix}。`);
  } catch (error) {
    return toResult(error);
  }
}

/** 重命名分组对应的远端仓库 */
export async function renameGroupRepo(groupId: string, newRepoName: string): Promise<IntegrationResult> {
  try {
    const config = getConfig();
    const group = findGroup(groupId);
    const repoName = toRepoName(newRepoName);
    if (!repoName) fail('INVALID_NAME', '仓库名称不合法。');
    if (group.repoFullName.split('/')[1] === repoName) return success('仓库名称未变化。');

    const token = await resolveToken(group.provider, group.authType);
    const renamed = await renameRepo(
      group.provider,
      token,
      group.repoFullName,
      repoName,
      buildDescription(undefined, group.name),
    );
    const marker = createMarker({
      groupId: group.id,
      groupName: group.name,
      repoFullName: renamed.fullName,
      provider: group.provider,
      createdAt: group.marker.createdAt,
    });
    const cloneUrl = makeCloneUrl(group.provider, renamed.fullName, token);
    const localPath = path.join(config.storageDir, group.localDir);
    await fs.writeFile(path.join(localPath, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`, 'utf-8');
    const client = simpleGit({ baseDir: localPath });
    await client.removeRemote('origin').catch(() => undefined);
    await client.addRemote('origin', cloneUrl);

    // 远端仓库内的 .mdvault.json 同步更新（repoFullName 已变化）
    const warnings: string[] = [];
    try {
      await commitAndPushMarker({ ...group, repoFullName: renamed.fullName }, `重命名仓库：${group.repoFullName} → ${renamed.fullName}`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      warnings.push(`远端标记推送失败：${detail}；本地标记已改，下次同步该分组时会自动提交推送`);
    }

    await saveConfig({
      ...config,
      groups: config.groups.map((item) =>
        item.id === groupId
          ? {
              ...item,
              repoFullName: renamed.fullName,
              repoUrl: cloneUrl,
              webUrl: renamed.webUrl || item.webUrl,
              marker,
            }
          : item,
      ),
      gitRepoUrl: stripCredentials(cloneUrl),
    });
    return success(`仓库已重命名为 ${renamed.fullName}${warnings.length ? `（${warnings.join('；')}）` : '（远端标记已同步）'}。`);
  } catch (error) {
    return toResult(error);
  }
}

/** 移除分组配置（保留本地文件，避免误删数据） */
export async function removeGroup(groupId: string): Promise<IntegrationResult> {
  try {
    const config = getConfig();
    findGroup(groupId);
    const remaining = config.groups.filter((group) => group.id !== groupId);
    await saveConfig({
      ...config,
      groups: remaining,
      activeGroupId: config.activeGroupId === groupId ? null : config.activeGroupId,
      gitRepoUrl: config.activeGroupId === groupId ? '' : config.gitRepoUrl,
    });
    applyActiveDirectory();
    return success('分组已从软件中移除，本地文件已保留。');
  } catch (error) {
    return toResult(error);
  }
}

/** 搜索可分享的用户 */
export async function findUsers(groupId: string, keyword: string): Promise<IntegrationResult<PlatformUser[]>> {
  try {
    const group = findGroup(groupId);
    const token = await resolveToken(group.provider, group.authType);
    if (keyword.trim().length < 2) return success('', []);
    const users = await searchUsers(group.provider, token, keyword);
    return success('', users);
  } catch (error) {
    return toResult(error);
  }
}

/** 分享分组给指定用户 */
export async function shareGroup(
  groupId: string,
  username: string,
  permission: 'read' | 'write',
): Promise<ShareResult> {
  try {
    const group = findGroup(groupId);
    const clean = username.trim().replace(/^@/, '');
    if (!clean) fail('INVALID_NAME', '请填写要分享的用户名。');
    if (await hasSession(group.provider) === false && group.authType === 'oauth') {
      fail('AUTH_REQUIRED', '授权已失效，请重新授权后再分享。');
    }
    const token = await resolveToken(group.provider, group.authType);
    await addCollaborator(group.provider, token, group.repoFullName, clean, permission);
    return success(`已将「${group.name}」以${permission === 'write' ? '可编辑' : '只读'}权限分享给 @${clean}。`, {
      username: clean,
      permission,
    });
  } catch (error) {
    return toResult(error);
  }
}

/** 列出分组的协作者 */
export async function groupCollaborators(groupId: string): Promise<IntegrationResult<Collaborator[]>> {
  try {
    const group = findGroup(groupId);
    const token = await resolveToken(group.provider, group.authType);
    const collaborators = await listCollaborators(group.provider, token, group.repoFullName);
    return success('', collaborators);
  } catch (error) {
    return toResult(error);
  }
}

/** 清除某平台授权（不影响分组配置） */
export async function logoutProvider(provider: ProviderId): Promise<IntegrationResult> {
  await clearSession(provider);
  return success('已清除本地授权。');
}
