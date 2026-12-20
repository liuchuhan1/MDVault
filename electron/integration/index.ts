import { ipcMain } from 'electron';
import { listProviders } from './providers.ts';
import { runDeviceFlow } from './oauth.ts';
import { ghCliDetect, ghCliLogin } from './ghcli.ts';
import { resolveCurrentUser } from './http.ts';
import { getClientId, hasSession, saveClientId, setSession } from './credentials.ts';
import {
  activateGroup,
  createGroup,
  findUsers,
  groupCollaborators,
  importGroup,
  listGroups,
  logoutProvider,
  removeGroup,
  renameGroup,
  renameGroupRepo,
  scanMarkedGroups,
  shareGroup,
} from './manager.ts';
import type {
  AuthType,
  CreateGroupInput,
  IntegrationResult,
  ProviderId,
  RepoGroup,
} from '../../types/integration';

/** 只把非敏感字段交给渲染进程 */
function publicGroup(
  result: IntegrationResult<RepoGroup>,
): IntegrationResult<{ id: string; name: string; repoFullName: string }> {
  if (!result.ok || !result.data) return result;
  return {
    ok: true,
    message: result.message,
    data: {
      id: result.data.id,
      name: result.data.name,
      repoFullName: result.data.repoFullName,
    },
  };
}

/** 当前进行中的 OAuth 授权取消器（供「取消授权」按钮调用） */
let activeOauthCancel: (() => void) | null = null;

/** 注册所有 Git 集成相关 IPC */
export function registerIntegrationIpc(): void {
  ipcMain.handle('integration:providers', () => ({ ok: true, data: listProviders() }));

  ipcMain.handle('integration:ghDetect', () => ghCliDetect());
  ipcMain.handle('integration:ghLogin', async (_event, provider: ProviderId) => ghCliLogin(provider));

  ipcMain.handle('integration:getClientId', async (_event, provider: ProviderId) => ({
    ok: true,
    data: await getClientId(provider),
  }));
  ipcMain.handle('integration:saveClientId', async (_event, provider: ProviderId, clientId: string) => {
    await saveClientId(provider, clientId);
    return { ok: true };
  });

  ipcMain.handle('integration:oauthLogin', async (event, provider: ProviderId, clientId: string) => {
    let cancelled = false;
    activeOauthCancel = () => {
      cancelled = true;
    };
    try {
      const session = await runDeviceFlow(
        provider,
        clientId,
        (message) => {
          event.sender.send('integration:oauthProgress', message);
        },
        {
          onUserCode: (info) => event.sender.send('integration:oauthUserCode', info),
          isCancelled: () => cancelled,
        },
      );
      return { ok: true, message: `已通过 OAuth 登录 ${session.username ?? ''}`, data: session.username };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    } finally {
      activeOauthCancel = null;
    }
  });

  /** 用户点击「取消授权」：终止进行中的设备码轮询 */
  ipcMain.handle('integration:oauthCancel', () => {
    activeOauthCancel?.();
    return { ok: true, message: '已请求取消授权。' };
  });

  ipcMain.handle(
    'integration:patLogin',
    async (_event, provider: ProviderId, token: string, authType: AuthType) => {
      try {
        if (!token?.trim()) return { ok: false, message: '请先填写 API Key。' };
        const user = await resolveCurrentUser(provider, token.trim());
        await setSession({
          provider,
          token: token.trim(),
          tokenType: authType,
          username: user.username,
          createdAt: Date.now(),
        });
        return { ok: true, message: `API Key 验证通过，已登录 @${user.username}`, data: user.username };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
      }
    },
  );

  ipcMain.handle('integration:hasSession', async (_event, provider: ProviderId) => ({
    ok: true,
    data: await hasSession(provider),
  }));

  ipcMain.handle('integration:createGroup', async (_event, input: CreateGroupInput) =>
    publicGroup(await createGroup(input)),
  );
  ipcMain.handle(
    'integration:importGroup',
    async (
      _event,
      input: { provider: ProviderId; repoFullName: string; authType: AuthType; token?: string },
    ) => publicGroup(await importGroup(input)),
  );
  ipcMain.handle('integration:listGroups', () => listGroups());
  ipcMain.handle('integration:activateGroup', async (_event, groupId: string | null) => activateGroup(groupId));
  ipcMain.handle('integration:renameGroup', async (_event, groupId: string, name: string) =>
    renameGroup(groupId, name),
  );
  ipcMain.handle('integration:renameGroupRepo', async (_event, groupId: string, repoName: string) =>
    renameGroupRepo(groupId, repoName),
  );
  ipcMain.handle('integration:scanMarked', async (_event, provider: ProviderId, authType: AuthType) =>
    scanMarkedGroups(provider, authType),
  );
  ipcMain.handle('integration:removeGroup', async (_event, groupId: string) => removeGroup(groupId));

  ipcMain.handle('integration:findUsers', async (_event, groupId: string, keyword: string) =>
    findUsers(groupId, keyword),
  );
  ipcMain.handle(
    'integration:shareGroup',
    async (_event, groupId: string, username: string, permission: 'read' | 'write') =>
      shareGroup(groupId, username, permission),
  );
  ipcMain.handle('integration:collaborators', async (_event, groupId: string) => groupCollaborators(groupId));
  ipcMain.handle('integration:logout', async (_event, provider: ProviderId) => logoutProvider(provider));
}
