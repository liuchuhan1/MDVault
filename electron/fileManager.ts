import fs from 'node:fs/promises';
import path from 'node:path';
import { app, dialog, shell } from 'electron';
import type { AppConfig, NoteFile } from '../types/shared';

const DEFAULT_CONFIG: AppConfig = {
  storageDir: path.join(app.getPath('documents'), 'MDVault'),
  gitRepoUrl: '',
  gitBranch: 'main',
  authorName: 'MDVault',
  authorEmail: 'mdvault@local',
  syncOnStartup: false,
  closeBehavior: 'ask',
  theme: 'light',
  groups: [],
  activeGroupId: null,
};

let config: AppConfig = { ...DEFAULT_CONFIG };
/** 当前笔记工作目录。为分组模式时指向该分组的独立目录。 */
let baseDir = config.storageDir;

function configPath(): string {
  return path.join(app.getPath('userData'), 'config.json');
}

export function getBaseDir(): string {
  return baseDir;
}

export function setBaseDir(dir: string): void {
  baseDir = dir;
}

/** 依据当前配置切换工作目录（切换分组或存储目录后调用） */
export function applyActiveDirectory(): string {
  const active = config.groups.find((group) => group.id === config.activeGroupId);
  baseDir = active ? path.join(config.storageDir, active.localDir) : config.storageDir;
  return baseDir;
}

function toNoteFile(name: string, stat?: { size: number; mtimeMs: number }): Promise<NoteFile> {
  return fs.stat(path.join(getBaseDir(), name)).then((s) => ({
    name,
    title: name.replace(/\.md$/i, ''),
    size: stat?.size ?? s.size,
    mtime: stat?.mtimeMs ?? s.mtimeMs,
  }));
}

/** 阻止路径穿越，只允许多级目录中的纯文件名 */
function resolveNote(name: string): string {
  if (!name || /[\\/]/.test(name) || name === '.' || name === '..') {
    throw new Error('非法文件名');
  }
  const base = path.resolve(getBaseDir());
  const target = path.resolve(base, name);
  if (path.dirname(target) !== base) throw new Error('非法文件名');
  return target;
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function uniqueName(title: string): Promise<string> {
  const clean = title.trim().replace(/[\\/:*?"<>|]/g, '_') || '未命名笔记';
  let candidate = `${clean}.md`;
  let index = 1;
  while (await exists(resolveNote(candidate))) {
    candidate = `${clean} (${index++}).md`;
  }
  return candidate;
}

export async function initConfig(): Promise<AppConfig> {
  let needsWriteBack = false;
  try {
    const raw = await fs.readFile(configPath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    config = {
      ...DEFAULT_CONFIG,
      ...parsed,
      groups: Array.isArray(parsed.groups) ? parsed.groups : [],
      activeGroupId: parsed.activeGroupId ?? null,
    };
    // 旧版本配置缺少新字段时回写，确保磁盘配置与内存一致
    if (!Array.isArray(parsed.groups) || parsed.activeGroupId === undefined) needsWriteBack = true;
  } catch {
    config = { ...DEFAULT_CONFIG };
    needsWriteBack = true;
  }
  if (needsWriteBack) {
    await fs.mkdir(path.dirname(configPath()), { recursive: true });
    await fs.writeFile(configPath(), JSON.stringify(config, null, 2), 'utf-8');
  }
  await fs.mkdir(config.storageDir, { recursive: true });
  applyActiveDirectory();
  await fs.mkdir(baseDir, { recursive: true });
  return config;
}

export function getConfig(): AppConfig {
  return config;
}

export async function saveConfig(next: AppConfig): Promise<AppConfig> {
  config = {
    ...next,
    groups: Array.isArray(next.groups) ? next.groups : [],
  };
  await fs.mkdir(path.dirname(configPath()), { recursive: true });
  await fs.writeFile(configPath(), JSON.stringify(config, null, 2), 'utf-8');
  await fs.mkdir(config.storageDir, { recursive: true });
  applyActiveDirectory();
  await fs.mkdir(baseDir, { recursive: true });
  return config;
}

export async function selectDirectory(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    title: '选择 Markdown 存储目录',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

export async function listFiles(): Promise<NoteFile[]> {
  await fs.mkdir(getBaseDir(), { recursive: true });
  const entries = await fs.readdir(getBaseDir(), { withFileTypes: true });
  const notes = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
      .map((entry) => toNoteFile(entry.name)),
  );
  return notes.sort((a, b) => b.mtime - a.mtime);
}

export async function readFile(name: string): Promise<string> {
  return fs.readFile(resolveNote(name), 'utf-8');
}

export async function createFile(title = '未命名笔记'): Promise<NoteFile> {
  const name = await uniqueName(title);
  await fs.writeFile(resolveNote(name), `# ${name.replace(/\.md$/i, '')}\n\n`, 'utf-8');
  return toNoteFile(name);
}

export async function importFiles(): Promise<NoteFile[]> {
  const result = await dialog.showOpenDialog({
    title: '导入 Markdown 文件',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Markdown 文件', extensions: ['md', 'markdown', 'txt'] },
      { name: '所有文件', extensions: ['*'] },
    ],
  });
  if (result.canceled) return [];

  const imported: NoteFile[] = [];
  for (const source of result.filePaths) {
    const basename = path.basename(source, path.extname(source));
    const name = await uniqueName(basename);
    await fs.copyFile(source, resolveNote(name));
    imported.push(await toNoteFile(name));
  }
  return imported;
}

export async function saveFile(name: string, content: string): Promise<NoteFile> {
  await fs.writeFile(resolveNote(name), content, 'utf-8');
  return toNoteFile(name);
}

export async function renameFile(oldName: string, newTitle: string): Promise<NoteFile> {
  const clean = newTitle.trim().replace(/[\\/:*?"<>|]/g, '_') || '未命名笔记';
  let candidate = `${clean}.md`;
  let index = 1;
  while (candidate !== oldName && (await exists(resolveNote(candidate)))) {
    candidate = `${clean} (${index++}).md`;
  }
  if (candidate === oldName) return toNoteFile(oldName);
  await fs.rename(resolveNote(oldName), resolveNote(candidate));
  return toNoteFile(candidate);
}

export async function deleteFile(name: string): Promise<void> {
  await fs.unlink(resolveNote(name));
}

export async function openInFolder(): Promise<void> {
  await shell.openPath(getBaseDir());
}
