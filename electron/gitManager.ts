import fs from 'node:fs/promises';
import path from 'node:path';
import { simpleGit, type SimpleGit } from 'simple-git';
import { getBaseDir, getConfig, saveConfig } from './fileManager';
import { conflictCopyName } from './integration/core.ts';
import type { ConflictChoice, ConflictFile, GitStatus, SyncResult } from '../types/shared';

/** 对当前工作目录（根目录或激活分组目录）执行 Git 操作 */
export function gitAt(baseDir?: string): SimpleGit {
  return simpleGit({ baseDir: baseDir ?? getBaseDir() });
}

function git(): SimpleGit {
  return gitAt();
}

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const useful = lines.find((line) => /fatal:|error:|error /i.test(line)) ?? lines[lines.length - 1] ?? raw;
  return useful.slice(0, 320);
}

async function isRepo(client: SimpleGit): Promise<boolean> {
  try {
    return await client.checkIsRepo();
  } catch {
    return false;
  }
}

async function ensureIdentity(client: SimpleGit): Promise<void> {
  const { authorName, authorEmail } = getConfig();
  await client.addConfig('user.name', authorName || 'MDVault', false, 'local');
  await client.addConfig('user.email', authorEmail || 'mdvault@local', false, 'local');
  // 让 diff/log 输出中文文件名不转义，冲突文件路径才能正确回传界面
  await client.addConfig('core.quotepath', 'false', false, 'local');
}

async function isShallow(client: SimpleGit): Promise<boolean> {
  try {
    return (await client.raw('rev-parse', '--is-shallow-repository')).trim() === 'true';
  } catch {
    return false;
  }
}

/** 是否存在进行中的合并（上次同步冲突未处理完） */
async function hasPendingMerge(client: SimpleGit): Promise<boolean> {
  try {
    return (await client.raw('rev-parse', '-q', '--verify', 'MERGE_HEAD')).trim().length > 0;
  } catch {
    return false;
  }
}

/** 当前处于未合并（冲突）状态的文件列表 */
async function unmergedFiles(client: SimpleGit): Promise<string[]> {
  try {
    const out = await client.diff(['--name-only', '--diff-filter=U']);
    return out
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function fileTimeAt(client: SimpleGit, ref: string, file: string): Promise<string | undefined> {
  try {
    const out = (await client.raw('log', '-1', '--format=%cI', ref, '--', file)).trim();
    return out || undefined;
  } catch {
    return undefined;
  }
}

/** 某个引用里是否存在该文件 */
async function refHasFile(client: SimpleGit, ref: string, file: string): Promise<boolean> {
  try {
    await client.raw('cat-file', '-e', `${ref}:${file}`);
    return true;
  } catch {
    return false;
  }
}

/** 组装冲突文件信息（附双方最后修改时间，供界面展示） */
async function describeConflicts(client: SimpleGit, paths: string[]): Promise<ConflictFile[]> {
  const pendingMerge = await hasPendingMerge(client);
  return Promise.all(
    paths.map(async (filePath) => ({
      path: filePath,
      localTime: pendingMerge ? await fileTimeAt(client, 'HEAD', filePath) : undefined,
      remoteTime: pendingMerge ? await fileTimeAt(client, 'MERGE_HEAD', filePath) : undefined,
    })),
  );
}

export async function getGitStatus(): Promise<GitStatus> {
  const config = getConfig();
  const client = git();
  const empty: GitStatus = {
    initialized: false,
    branch: config.gitBranch || 'main',
    remoteUrl: config.gitRepoUrl,
    changedFiles: [],
    hasChanges: false,
  };

  if (!(await isRepo(client))) return empty;

  let branch = config.gitBranch || 'main';
  try {
    branch = (await client.branch()).current || branch;
  } catch {
    /* 忽略：保留配置中的分支名 */
  }

  let remoteUrl = config.gitRepoUrl;
  try {
    const remotes = await client.getRemotes(true);
    const origin = remotes.find((remote) => remote.name === 'origin');
    if (origin?.refs?.fetch) remoteUrl = origin.refs.fetch;
  } catch {
    /* 忽略 */
  }

  let changedFiles: string[] = [];
  try {
    const status = await client.status();
    changedFiles = status.files.map((file) => file.path);
  } catch {
    /* 忽略 */
  }

  let lastCommit: GitStatus['lastCommit'];
  try {
    const log = await client.log({ maxCount: 1 });
    if (log.latest) {
      lastCommit = {
        hash: log.latest.hash.slice(0, 7),
        message: log.latest.message,
        date: log.latest.date,
      };
    }
  } catch {
    /* 空仓库没有提交记录 */
  }

  return {
    initialized: true,
    branch,
    remoteUrl,
    changedFiles,
    hasChanges: changedFiles.length > 0,
    lastCommit,
  };
}

/** 连接私有仓库：空目录直接 clone，已有笔记则初始化后合并远程内容 */
export async function connectRepo(url: string, branch: string): Promise<SyncResult> {
  const config = getConfig();
  const dir = getBaseDir();
  const trimmed = url.trim();
  const targetBranch = branch.trim() || 'main';

  if (!trimmed) return { ok: false, message: '请先填写 Git 仓库地址。' };

  await fs.mkdir(dir, { recursive: true });
  const client = simpleGit({ baseDir: dir });

  try {
    if (await isRepo(client)) {
      try {
        await client.removeRemote('origin');
      } catch {
        /* 原本没有 origin */
      }
      await client.addRemote('origin', trimmed);
      try {
        await client.fetch('origin', targetBranch);
      } catch {
        /* 远程可能为空 */
      }
    } else {
      const entries = await fs.readdir(dir);
      if (entries.length === 0) {
        await simpleGit().clone(trimmed, dir, ['--branch', targetBranch]);
      } else {
        await client.raw('init', '-b', targetBranch);
        await client.addRemote('origin', trimmed);
        await ensureIdentity(client);
        await client.add('-A');
        await client.commit('初始化本地笔记仓库');
        try {
          await client.fetch('origin', targetBranch);
          await client.pull('origin', targetBranch, {
            '--allow-unrelated-histories': null,
            '--no-edit': null,
          });
        } catch {
          /* 远程为空或存在冲突时保留本地内容，后续可手动处理 */
        }
      }
    }

    await saveConfig({ ...config, gitRepoUrl: trimmed, gitBranch: targetBranch });
    return { ok: true, message: `已连接私有仓库（${targetBranch} 分支）。` };
  } catch (error) {
    return { ok: false, message: `连接失败：${errorMessage(error)}` };
  }
}

/**
 * 三层同步策略（与 GitHub 代码协作逻辑一致，对笔记用户友好）：
 * ① 先本地提交快照——任何后续操作都留了底，永不丢数据；
 * ② 与云端比对：仅云端新→下载；仅本地新→上传；不同文件/不同段落的改动→三方合并自动融合；
 * ③ 只有同一文件同一处都被修改（真冲突）时暂停同步，返回冲突文件清单，
 *    由用户在界面上逐文件选择「保留本地 / 下载云端 / 两者都保留」后继续完成合并。
 */
export async function sync(message?: string): Promise<SyncResult> {
  const config = getConfig();
  const client = git();

  if (!(await isRepo(client))) {
    return { ok: false, message: '当前目录还不是 Git 仓库，请先在设置中连接私有仓库。' };
  }

  const branch = config.gitBranch || 'main';
  let committed = false;
  let pulled = false;
  let pushed = false;

  try {
    await ensureIdentity(client);

    // 上次中断的合并：有 MERGE_HEAD 就回滚到快照状态；只有残留冲突文件则直接交给冲突弹窗处理
    const staleUnmerged = await unmergedFiles(client);
    if (await hasPendingMerge(client)) {
      await client.raw('merge', '--abort').catch(() => undefined);
    } else if (staleUnmerged.length > 0) {
      const conflicts = await describeConflicts(client, staleUnmerged);
      return {
        ok: false,
        message: `上次的同步尚未处理完，${staleUnmerged.length} 个文件需要你决定保留方式。`,
        conflicts,
      };
    }

    // ① 本地快照提交
    const status = await client.status();
    if (status.files.length > 0) {
      await client.add('-A');
      const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16);
      await client.commit(message?.trim() || `更新笔记 ${stamp}`);
      committed = true;
    }

    const remotes = await client.getRemotes();
    if (!remotes.some((remote) => remote.name === 'origin')) {
      if (!config.gitRepoUrl) {
        return { ok: false, message: '尚未配置远程仓库地址，请在设置中填写。', committed };
      }
      await client.addRemote('origin', config.gitRepoUrl);
    }

    // 浅克隆仓库先补全历史，否则三方合并找不到共同祖先
    if (await isShallow(client)) {
      await client.raw('fetch', '--unshallow', 'origin', branch).catch(() => undefined);
    }
    try {
      await client.fetch('origin', branch);
    } catch {
      /* 远端可能还没有分支 */
    }

    const remoteRef = `origin/${branch}`;
    const remoteExists = await (async () => {
      try {
        await client.raw('rev-parse', '--verify', '--quiet', remoteRef);
        return true;
      } catch {
        return false;
      }
    })();

    // 云端还没有分支：首次推送
    if (!remoteExists) {
      await client.push('origin', branch, { '--set-upstream': null });
      pushed = true;
      return { ok: true, message: '同步完成：已推送（云端为空，首次建立）。', committed, pushed };
    }

    // ② 与云端比对：ahead=本地独有提交数，behind=云端独有提交数
    const counts = (
      await client.raw('rev-list', '--left-right', '--count', `HEAD...${remoteRef}`)
    )
      .trim()
      .split(/\s+/);
    const ahead = Number(counts[0]) || 0;
    const behind = Number(counts[1]) || 0;

    if (behind === 0) {
      await client.push('origin', branch, { '--set-upstream': null });
      pushed = true;
      return {
        ok: true,
        message: ahead === 0 ? '已是最新，无需同步。' : '同步完成：已推送本地改动。',
        committed,
        pushed,
      };
    }

    if (ahead === 0) {
      // 仅云端更新：快进下载，本地没有任何未推送提交，直接覆盖是安全的
      await client.raw('merge', '--ff-only', remoteRef);
      pulled = true;
      return { ok: true, message: '同步完成：已下载云端最新内容。', committed, pulled };
    }

    // ③ 双方都有更新：尝试三方合并（不同文件、同文件不同段落都能自动融合）
    try {
      await client.raw('merge', '--no-edit', remoteRef);
    } catch {
      const files = await unmergedFiles(client);
      if (files.length > 0) {
        return {
          ok: false,
          message: `本地与云端修改了相同内容，${files.length} 个文件需要你决定保留方式。`,
          committed,
          conflicts: await describeConflicts(client, files),
        };
      }
      // 无冲突却合并失败：通常是两边历史无关（各自初始化的仓库），允许合并无关历史重试一次
      try {
        await client.raw('merge', '--no-edit', '--allow-unrelated-histories', remoteRef);
      } catch (retryError) {
        await client.raw('merge', '--abort').catch(() => undefined);
        return { ok: false, message: `合并失败：${errorMessage(retryError)}`, committed };
      }
    }
    pulled = true;

    await client.push('origin', branch, { '--set-upstream': null });
    pushed = true;
    return { ok: true, message: '同步完成：本地与云端改动已自动合并并推送。', committed, pulled, pushed };
  } catch (error) {
    return { ok: false, message: `同步失败：${errorMessage(error)}`, committed, pulled, pushed };
  }
}

/** 把本地/云端版本落地为工作区内容，并标记冲突已解决 */
async function applyConflictChoice(
  client: SimpleGit,
  file: string,
  choice: ConflictChoice,
): Promise<void> {
  const baseDir = getBaseDir();
  const localExists = await refHasFile(client, 'HEAD', file);
  const remoteExists = await refHasFile(client, 'MERGE_HEAD', file);

  if (choice === 'both') {
    // 本地版本另存冲突副本（内容取自本地快照，避免拿到带冲突标记的文本）
    if (localExists) {
      const content = await client.raw('show', `HEAD:${file}`);
      const dirRel = path.dirname(file);
      const dirAbs = path.join(baseDir, dirRel === '.' ? '' : dirRel);
      const entries = await fs.readdir(dirAbs).catch(() => [] as string[]);
      const copyName = conflictCopyName(path.basename(file), entries);
      await fs.writeFile(path.join(dirAbs, copyName), content.endsWith('\n') ? content : `${content}\n`, 'utf-8');
      const rel = path.relative(baseDir, path.join(dirAbs, copyName)).replace(/\\/g, '/');
      await client.add(['-f', rel]);
    }
    if (remoteExists) {
      await client.raw('checkout', '--theirs', '--', file);
      await client.add(['-A', '--', file]);
    } else {
      await client.raw('rm', '-f', '--', file);
    }
    return;
  }

  const useLocal = choice === 'ours';
  if (useLocal ? localExists : remoteExists) {
    await client.raw('checkout', useLocal ? '--ours' : '--theirs', '--', file);
    await client.add(['-A', '--', file]);
  } else {
    await client.raw('rm', '-f', '--', file);
  }
}

/** 用户逐文件提交保留方式后，完成合并提交并推送 */
export async function resolveConflicts(choices: Record<string, ConflictChoice>): Promise<SyncResult> {
  const config = getConfig();
  const client = git();

  try {
    const files = await unmergedFiles(client);
    if (files.length === 0) {
      return { ok: false, message: '当前没有待处理的同步冲突。' };
    }

    for (const file of files) {
      const choice = choices[file];
      if (!choice) {
        return { ok: false, message: `文件「${file}」尚未选择保留方式。` };
      }
      await applyConflictChoice(client, file, choice);
    }

    await client.raw('commit', '--no-edit');
    const branch = config.gitBranch || 'main';
    await client.push('origin', branch, { '--set-upstream': null });
    return { ok: true, message: '冲突已处理：合并完成并已推送云端。', committed: true, pulled: true, pushed: true };
  } catch (error) {
    return { ok: false, message: `处理冲突失败：${errorMessage(error)}` };
  }
}

/** 放弃本次同步：回滚合并状态，本地保持快照提交时的内容 */
export async function abortSync(): Promise<SyncResult> {
  const client = git();
  try {
    if (await hasPendingMerge(client)) {
      await client.raw('merge', '--abort');
    } else if ((await unmergedFiles(client)).length > 0) {
      await client.raw('merge', '--abort').catch(() => undefined);
    } else {
      return { ok: true, message: '当前没有进行中的同步。' };
    }
    return { ok: true, message: '已取消同步：云端改动未合并，本地内容保持不变。' };
  } catch (error) {
    return { ok: false, message: `取消同步失败：${errorMessage(error)}` };
  }
}
