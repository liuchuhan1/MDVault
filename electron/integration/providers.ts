import type { ProviderConfig, ProviderId } from '../../types/integration';

/**
 * 平台能力表。
 * Gitee 的 OAuth 应用权限模型无法保证创建私有仓库，因此 oauthCreateRepo 设为 false，
 * 界面会自动引导用户走 API Key（PAT）路径；这正好覆盖“平台不支持自动创建”的回退场景。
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
    defaultClientId: '',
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
    deviceUrl: 'https://gitlab.com/oauth/device_authorization',
    tokenUrl: 'https://gitlab.com/oauth/token',
    tokenCreateUrl:
      'https://gitlab.com/-/user_settings/personal_access_tokens?name=MDVault&scopes=api,read_user,write_repository',
    oauthAppUrl: 'https://gitlab.com/-/profile/applications',
    cloneHost: 'gitlab.com',
    defaultClientId: '',
    capabilities: {
      deviceFlow: true,
      oauthCreateRepo: true,
      patCreateRepo: true,
      oauthScopes: ['api', 'read_user', 'write_repository'],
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
