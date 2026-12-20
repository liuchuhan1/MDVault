export interface AppConfig {
  /** 独立存储目录（绝对路径） */
  storageDir: string;
  /** 私有 Git 仓库地址 */
  gitRepoUrl: string;
  /** 同步分支 */
  gitBranch: string;
  /** 提交作者 */
  authorName: string;
  authorEmail: string;
  /** 启动时自动同步 */
  syncOnStartup: boolean;
  /** 窗口关闭行为：ask=每次询问 tray=最小化到任务栏 exit=直接退出 */
  closeBehavior: 'ask' | 'tray' | 'exit';
  /** 界面主题 */
  theme: 'light' | 'dark';
  /** 笔记分组（每个分组对应一个专用私有仓库） */
  groups: import('./integration').RepoGroup[];
  /** 当前激活的分组 id；null 表示使用根存储目录 */
  activeGroupId: string | null;
}

export interface NoteFile {
  /** 文件名，含 .md 后缀 */
  name: string;
  /** 不含后缀的标题 */
  title: string;
  /** 字节大小 */
  size: number;
  /** 修改时间戳（毫秒） */
  mtime: number;
}

export interface GitStatus {
  initialized: boolean;
  branch: string;
  remoteUrl: string;
  changedFiles: string[];
  hasChanges: boolean;
  lastCommit?: {
    hash: string;
    message: string;
    date: string;
  };
}

/** 同步冲突文件信息 */
export interface ConflictFile {
  /** 相对当前工作目录的路径（正斜杠分隔） */
  path: string;
  /** 本地版本最后修改时间（ISO 8601，可能缺失） */
  localTime?: string;
  /** 云端版本最后修改时间（ISO 8601，可能缺失） */
  remoteTime?: string;
}

/** 冲突保留方式：ours=保留本地 theirs=下载云端 both=两者都保留 */
export type ConflictChoice = 'ours' | 'theirs' | 'both';

export interface SyncResult {
  ok: boolean;
  message: string;
  committed?: boolean;
  pulled?: boolean;
  pushed?: boolean;
  /** 同步发现冲突时返回；用户逐文件决策后调用 resolveConflicts 继续完成合并 */
  conflicts?: ConflictFile[];
}

import type {
  AuthType,
  Collaborator,
  CreateGroupInput,
  GroupView,
  IntegrationResult,
  MarkedRepoInfo,
  PlatformUser,
  ProviderConfig,
  ProviderId,
  RepoGroup,
  ShareResult,
} from './integration';

export interface Api {
  getConfig: () => Promise<AppConfig>;
  saveConfig: (config: AppConfig) => Promise<AppConfig>;
  selectDirectory: () => Promise<string | null>;
  listFiles: () => Promise<NoteFile[]>;
  readFile: (name: string) => Promise<string>;
  createFile: (title?: string) => Promise<NoteFile>;
  importFiles: () => Promise<NoteFile[]>;
  saveFile: (name: string, content: string) => Promise<NoteFile>;
  renameFile: (oldName: string, newTitle: string) => Promise<NoteFile>;
  deleteFile: (name: string) => Promise<void>;
  openInFolder: () => Promise<void>;
  getGitStatus: () => Promise<GitStatus>;
  sync: (message?: string) => Promise<SyncResult>;
  /** 逐文件提交冲突保留方式（ours/theirs/both），全部处理后自动完成合并并推送 */
  resolveConflicts: (choices: Record<string, ConflictChoice>) => Promise<SyncResult>;
  /** 放弃本次同步：回滚合并状态，本地保持快照提交时的内容 */
  abortSync: () => Promise<SyncResult>;
  connectRepo: (url: string, branch: string) => Promise<SyncResult>;
  openExternal: (url: string) => Promise<void>;

  // Git 仓库集成
  providers: () => Promise<IntegrationResult<ProviderConfig[]>>;
  ghDetect: () => Promise<IntegrationResult<{ installed: boolean; loggedIn: boolean }>>;
  ghLogin: (provider: ProviderId) => Promise<IntegrationResult<string>>;
  getClientId: (provider: ProviderId) => Promise<IntegrationResult<string>>;
  saveClientId: (provider: ProviderId, clientId: string) => Promise<IntegrationResult>;
  oauthLogin: (provider: ProviderId, clientId: string) => Promise<IntegrationResult<string>>;
  /** 取消进行中的 OAuth 设备码授权 */
  oauthCancel: () => Promise<IntegrationResult>;
  /** OAuth 授权拿到设备验证码后回调（外部浏览器授权模式） */
  onOAuthUserCode: (callback: (info: { userCode: string; verificationUri: string }) => void) => () => void;
  patLogin: (provider: ProviderId, token: string, authType: AuthType) => Promise<IntegrationResult<string>>;
  hasSession: (provider: ProviderId) => Promise<IntegrationResult<boolean>>;
  createGroup: (input: CreateGroupInput) => Promise<IntegrationResult<{ id: string; name: string; repoFullName: string }>>;
  /** 扫描当前账号私有仓库中带 MDVault 标记的仓库，供直接选择并同步为分组 */
  scanMarkedGroups: (provider: ProviderId, authType: AuthType) => Promise<IntegrationResult<MarkedRepoInfo[]>>;
  importGroup: (
    input: { provider: ProviderId; repoFullName: string; authType: AuthType; token?: string },
  ) => Promise<IntegrationResult<{ id: string; name: string; repoFullName: string }>>;
  listGroups: () => Promise<IntegrationResult<GroupView[]>>;
  activateGroup: (groupId: string | null) => Promise<IntegrationResult>;
  renameGroup: (groupId: string, name: string) => Promise<IntegrationResult>;
  renameGroupRepo: (groupId: string, repoName: string) => Promise<IntegrationResult>;
  removeGroup: (groupId: string) => Promise<IntegrationResult>;
  findUsers: (groupId: string, keyword: string) => Promise<IntegrationResult<PlatformUser[]>>;
  shareGroup: (groupId: string, username: string, permission: 'read' | 'write') => Promise<ShareResult>;
  collaborators: (groupId: string) => Promise<IntegrationResult<Collaborator[]>>;
  logout: (provider: ProviderId) => Promise<IntegrationResult>;
  onOAuthProgress: (callback: (message: string) => void) => () => void;
}
