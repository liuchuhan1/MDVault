import fs from 'node:fs/promises';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import type { AuthSession, ProviderId } from '../../types/integration';

type CredentialMap = Partial<Record<ProviderId, AuthSession>>;

function credentialFile(): string {
  return path.join(app.getPath('userData'), 'credentials.enc');
}

async function readMap(): Promise<CredentialMap> {
  try {
    const buffer = await fs.readFile(credentialFile());
    const text = safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(buffer)
      : buffer.toString('utf-8');
    return JSON.parse(text) as CredentialMap;
  } catch {
    return {};
  }
}

async function writeMap(map: CredentialMap): Promise<void> {
  const text = JSON.stringify(map);
  const payload = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(text)
    : Buffer.from(text, 'utf-8');
  await fs.mkdir(path.dirname(credentialFile()), { recursive: true });
  await fs.writeFile(credentialFile(), payload, { mode: 0o600 });
}

/** 读取某平台的授权会话；会话中 token 仅在主进程内流转，不发给渲染进程 */
export async function getSession(provider: ProviderId): Promise<AuthSession | null> {
  const map = await readMap();
  return map[provider] ?? null;
}

export async function setSession(session: AuthSession): Promise<void> {
  const map = await readMap();
  map[session.provider] = session;
  await writeMap(map);
}

export async function clearSession(provider: ProviderId): Promise<void> {
  const map = await readMap();
  delete map[provider];
  await writeMap(map);
}

/** 供 UI 展示：是否已有授权（不返回 token） */
export async function hasSession(provider: ProviderId): Promise<boolean> {
  return (await getSession(provider)) !== null;
}

/* ==================== OAuth Client ID 记忆 ==================== */

type ClientIdMap = Partial<Record<ProviderId, string>>;

function clientIdFile(): string {
  return path.join(app.getPath('userData'), 'client-ids.json');
}

async function readClientIds(): Promise<ClientIdMap> {
  try {
    return JSON.parse(await fs.readFile(clientIdFile(), 'utf-8')) as ClientIdMap;
  } catch {
    return {};
  }
}

/** 读取用户上次填写的 Client ID（非密钥，明文存储即可） */
export async function getClientId(provider: ProviderId): Promise<string> {
  const map = await readClientIds();
  return map[provider] ?? '';
}

/** 记住用户填写的 Client ID，下次免填 */
export async function saveClientId(provider: ProviderId, clientId: string): Promise<void> {
  const map = await readClientIds();
  const value = clientId.trim();
  if (value) map[provider] = value;
  else delete map[provider];
  await fs.mkdir(path.dirname(clientIdFile()), { recursive: true });
  await fs.writeFile(clientIdFile(), JSON.stringify(map, null, 2), 'utf-8');
}
