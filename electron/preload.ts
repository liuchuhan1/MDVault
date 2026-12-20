import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../types/shared';

const api: Api = {
  getConfig: () => ipcRenderer.invoke('app:getConfig'),
  saveConfig: (config) => ipcRenderer.invoke('app:saveConfig', config),
  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),

  listFiles: () => ipcRenderer.invoke('file:list'),
  readFile: (name) => ipcRenderer.invoke('file:read', name),
  createFile: (title) => ipcRenderer.invoke('file:create', title),
  importFiles: () => ipcRenderer.invoke('file:import'),
  saveFile: (name, content) => ipcRenderer.invoke('file:save', name, content),
  renameFile: (oldName, newTitle) => ipcRenderer.invoke('file:rename', oldName, newTitle),
  deleteFile: (name) => ipcRenderer.invoke('file:delete', name),
  openInFolder: () => ipcRenderer.invoke('file:openFolder'),

  getGitStatus: () => ipcRenderer.invoke('git:status'),
  sync: (message) => ipcRenderer.invoke('git:sync', message),
  resolveConflicts: (choices) => ipcRenderer.invoke('git:resolveConflicts', choices),
  abortSync: () => ipcRenderer.invoke('git:abortSync'),
  connectRepo: (url, branch) => ipcRenderer.invoke('git:connect', url, branch),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

  providers: () => ipcRenderer.invoke('integration:providers'),
  ghDetect: () => ipcRenderer.invoke('integration:ghDetect'),
  ghLogin: (provider) => ipcRenderer.invoke('integration:ghLogin', provider),
  getClientId: (provider) => ipcRenderer.invoke('integration:getClientId', provider),
  saveClientId: (provider, clientId) => ipcRenderer.invoke('integration:saveClientId', provider, clientId),
  oauthLogin: (provider, clientId) => ipcRenderer.invoke('integration:oauthLogin', provider, clientId),
  oauthCancel: () => ipcRenderer.invoke('integration:oauthCancel'),
  patLogin: (provider, token, authType) =>
    ipcRenderer.invoke('integration:patLogin', provider, token, authType),
  hasSession: (provider) => ipcRenderer.invoke('integration:hasSession', provider),
  createGroup: (input) => ipcRenderer.invoke('integration:createGroup', input),
  importGroup: (input) => ipcRenderer.invoke('integration:importGroup', input),
  scanMarkedGroups: (provider, authType) => ipcRenderer.invoke('integration:scanMarked', provider, authType),
  listGroups: () => ipcRenderer.invoke('integration:listGroups'),
  activateGroup: (groupId) => ipcRenderer.invoke('integration:activateGroup', groupId),
  renameGroup: (groupId, name) => ipcRenderer.invoke('integration:renameGroup', groupId, name),
  renameGroupRepo: (groupId, repoName) =>
    ipcRenderer.invoke('integration:renameGroupRepo', groupId, repoName),
  removeGroup: (groupId) => ipcRenderer.invoke('integration:removeGroup', groupId),
  findUsers: (groupId, keyword) => ipcRenderer.invoke('integration:findUsers', groupId, keyword),
  shareGroup: (groupId, username, permission) =>
    ipcRenderer.invoke('integration:shareGroup', groupId, username, permission),
  collaborators: (groupId) => ipcRenderer.invoke('integration:collaborators', groupId),
  logout: (provider) => ipcRenderer.invoke('integration:logout', provider),
  onOAuthProgress: (callback) => {
    const listener = (_event: unknown, message: string) => callback(message);
    ipcRenderer.on('integration:oauthProgress', listener);
    return () => ipcRenderer.removeListener('integration:oauthProgress', listener);
  },
  onOAuthUserCode: (callback) => {
    const listener = (_event: unknown, info: { userCode: string; verificationUri: string }) => callback(info);
    ipcRenderer.on('integration:oauthUserCode', listener);
    return () => ipcRenderer.removeListener('integration:oauthUserCode', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
