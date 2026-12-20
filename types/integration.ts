/** 支持的 Git 平台 */
export type ProviderId = 'github' | 'gitlab' | 'gitee';

/** 授权方式 */
export type AuthType = 'oauth' | 'pat';

/** 平台能力：决定走 OAuth 自动创建还是 API Key 回退路径 */
export interface ProviderCapabilities {
  /** 是否支持设备码 OAuth（桌面应用无需回调地址） */
  deviceFlow: boolean;
  /** OAuth token 是否可用于自动创建仓库 */
  oauthCreateRepo: boolean;
  /** 个人访问令牌是否可用于自动创建仓库 */
  patCreateRepo: boolean;
  /** OAuth 需要申请的 scope */
  oauthScopes: string[];
  /** PAT 需要勾选的权限（用于弹窗展示与创建链接） */
  patScopes: string[];
}

/** 平台端点与展示信息 */
export interface ProviderConfig {
  id: ProviderId;
  label: string;
  apiBase: string;
  deviceUrl: string;
  tokenUrl: string;
  /** 创建 PAT 的页面，带预选 scope 参数 */
  tokenCreateUrl: string;
  /** 注册 OAuth 应用（获取 Client ID）的页面 */
  oauthAppUrl: string;
  /** 克隆主机名 */
  cloneHost: string;
  capabilities: ProviderCapabilities;
  /** 默认 OAuth Client ID（官方 CLI 公开 ID，可由用户覆盖为自注册应用的 ID） */
  defaultClientId: string;
  /** 默认 Client ID 的来源说明（用于界面展示"无需注册"） */
  clientIdSource?: string;
}

/** OAuth 设备码响应 */
export interface DeviceCode {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
  expires_in: number;
  interval: number;
}

/** 授权会话 */
export interface AuthSession {
  provider: ProviderId;
  token: string;
  tokenType: AuthType;
  username?: string;
  scopes?: string[];
  createdAt: number;
}

/** 仓库统一标记（写入 .mdvault.json） */
export interface RepoMarker {
  app: 'MDVault';
  schema: 1;
  groupId: string;
  groupName: string;
  repoFullName: string;
  provider: ProviderId;
  createdAt: string;
}

/** 一个笔记分组 = 一个私有仓库 */
export interface RepoGroup {
  id: string;
  name: string;
  provider: ProviderId;
  repoFullName: string;
  repoUrl: string;
  webUrl: string;
  /** 相对 storageDir 的独立目录名 */
  localDir: string;
  branch: string;
  authType: AuthType;
  createdAt: number;
  marker: RepoMarker;
}

/** 创建分组的输入 */
export interface CreateGroupInput {
  provider: ProviderId;
  groupName: string;
  repoName: string;
  description?: string;
  authType: AuthType;
  /** PAT 路径下用户粘贴的令牌 */
  token?: string;
  /** 用户自备的 OAuth Client ID（可选，覆盖默认） */
  clientId?: string;
}

/** 扫描发现的带 MDVault 标记的私有仓库（供直接选择并同步为分组） */
export interface MarkedRepoInfo {
  repoFullName: string;
  groupName?: string;
  updatedAt?: string;
}

/** 平台用户（用于分享搜索） */
export interface PlatformUser {
  id: string | number;
  username: string;
  name?: string;
  avatarUrl?: string;
}

/** 协作者 */
export interface Collaborator {
  username: string;
  permission: string;
}

/** 统一结果类型 */
export interface IntegrationResult<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
  code?: ErrorCode;
}

/** 可预期的错误分类 */
export type ErrorCode =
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

/** 分享结果 */
export type ShareResult = IntegrationResult<{ username: string; permission: string }>;

/** 发给界面的分组视图（已移除凭据） */
export interface GroupView {
  id: string;
  name: string;
  provider: ProviderId;
  repoFullName: string;
  repoUrl: string;
  webUrl: string;
  branch: string;
  authType: AuthType;
  createdAt: number;
  active: boolean;
  authorized: boolean;
}
