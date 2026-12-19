import fs from 'node:fs/promises';
import { simpleGit, type SimpleGit } from 'simple-git';
import { getBaseDir, getConfig, saveConfig } from './fileManager';
import type { GitStatus, SyncResult } from '../types/shared';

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

/** 提交本地改动 → 拉取远程（rebase）→ 推送 */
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
        return { ok: false, message: '尚未配置远程仓库地址，请在设置中填写。' };
      }
      await client.addRemote('origin', config.gitRepoUrl);
    }

    try {
      await client.pull('origin', branch, { '--rebase': 'true' });
      pulled = true;
    } catch (error) {
      const detail = errorMessage(error);
      const remoteMissing =
        /couldn't find remote ref|no such ref|could not find remote branch|repository not found|remote.*not found/i.test(
          detail,
        );
      if (!remoteMissing) {
        await client.raw('rebase', '--abort').catch(() => undefined);
        return { ok: false, message: `拉取失败，可能遇到冲突：${detail}`, committed, pulled };
      }
    }

    try {
      await client.push('origin', branch, { '--set-upstream': null });
      pushed = true;
    } catch (error) {
      return { ok: false, message: `推送失败：${errorMessage(error)}`, committed, pulled };
    }

    const parts = [
      committed ? '已提交本地改动' : '无本地改动',
      pulled ? '已拉取远程内容' : '远程无更新',
      pushed ? '已推送' : '推送已跳过',
    ];
    return { ok: true, message: `同步完成：${parts.join('，')}。`, committed, pulled, pushed };
  } catch (error) {
    return { ok: false, message: `同步失败：${errorMessage(error)}`, committed, pulled, pushed };
  }
}
