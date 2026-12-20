import type { ProviderConfig, ProviderId } from '../../types/integration';

/**
 * 平台能力表。
 * - GitHub 复用 GitHub CLI（gh）的官方公开 Client ID：设备码流程实测可用，用户无需注册 OAuth 应用。
 * - GitLab 复用 GitLab CLI（glab）对 gitlab.com 的官方内置 Client ID：设备码流程实测可用
 *   （端点 /oauth/authorize_device，GitLab 17.1+ 支持，gitlab.com 始终可用）。
 * - Gitee 的 OAuth 应用权限模型无法保证创建私有仓库，且不支持设备码流程，oauthCreateRepo 设为 false，
 *   界面自动引导用户走 API Key（PAT）路径——PAT 无需注册任何应用，正好覆盖回退场景。
 * 如需调整，只改这里即可，无需改动流程代码。
 */
export const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  github: {
    id: 'github',
    label: 'GitHub',
    apiBase: 'https://api.github.com',
    deviceUrl: 'https://github.com/login/device/code',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    tokenCreateUrl: 'https://github.com/settings/tokens/new?scopes=repo,read:user&description=MDVault',
    oauthAppUrl: 'https://github.com/settings/developers',
    cloneHost: 'github.com',
    // GitHub CLI (gh) 官方 OAuth App 的公开 Client ID，支持设备码流程
    defaultClientId: '178c6fc778ccc68e1d6a',
    clientIdSource: 'GitHub CLI 官方公开 Client ID',
    capabilities: {
      deviceFlow: true,
      oauthCreateRepo: true,
      patCreateRepo: true,
      oauthScopes: ['repo', 'read:user'],
      patScopes: ['repo', 'read:user'],
    },
  },
  gitlab: {
    id: 'gitlab',
    label: 'GitLab',
    apiBase: 'https://gitlab.com/api/v4',
    // 注意：GitLab 设备码申请端点是 /oauth/authorize_device（下划线），不是 /oauth/device_authorization
    deviceUrl: 'https://gitlab.com/oauth/authorize_device',
    tokenUrl: 'https://gitlab.com/oauth/token',
    tokenCreateUrl:
      'https://gitlab.com/-/user_settings/personal_access_tokens?name=MDVault&scopes=api,read_user,write_repository',
    oauthAppUrl: 'https://gitlab.com/-/profile/applications',
    cloneHost: 'gitlab.com',
    // GitLab CLI (glab) 对 gitlab.com 的官方内置 OAuth 应用 ID（源码 internal/glinstance/host.go）
    defaultClientId: '41d48f9422ebd655dd9cf2947d6979681dfaddc6d0c56f7628f6ada59559af1e',
    clientIdSource: 'GitLab CLI 官方内置应用',
    capabilities: {
      deviceFlow: true,
      oauthCreateRepo: true,
      patCreateRepo: true,
      oauthScopes: ['openid', 'profile', 'read_user', 'write_repository', 'api'],
      patScopes: ['api', 'read_user', 'write_repository'],
    },
  },
  gitee: {
    id: 'gitee',
    label: 'Gitee',
    apiBase: 'https://gitee.com/api/v5',
    deviceUrl: '',
    tokenUrl: '',
    tokenCreateUrl: 'https://gitee.com/profile/personal_access_tokens',
    oauthAppUrl: 'https://gitee.com/profile/oauth_applications',
    cloneHost: 'gitee.com',
    defaultClientId: '',
    capabilities: {
      deviceFlow: false,
      oauthCreateRepo: false,
      patCreateRepo: true,
      oauthScopes: [],
      patScopes: ['projects', 'user_info'],
    },
  },
};

export function getProvider(id: ProviderId): ProviderConfig {
  const provider = PROVIDERS[id];
  if (!provider) throw new Error(`不支持的平台：${id}`);
  return provider;
}

export function listProviders(): ProviderConfig[] {
  return Object.values(PROVIDERS);
}

/** 该平台是否可走 OAuth 自动创建路径 */
export function canAutoCreate(id: ProviderId): boolean {
  return PROVIDERS[id].capabilities.deviceFlow && PROVIDERS[id].capabilities.oauthCreateRepo;
}
