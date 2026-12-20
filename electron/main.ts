import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron';
import {
  createFile,
  deleteFile,
  getConfig,
  importFiles,
  initConfig,
  listFiles,
  openInFolder,
  readFile,
  renameFile,
  saveConfig,
  saveFile,
  selectDirectory,
} from './fileManager';
import { abortSync, connectRepo, getGitStatus, resolveConflicts, sync } from './gitManager';
import { stripCredentials } from './integration/core.ts';
import { registerIntegrationIpc } from './integration/index.ts';
import type { ConflictChoice } from '../types/shared';

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 920,
    minHeight: 600,
    title: 'MDVault',
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  Menu.setApplicationMenu(null);

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpc(): void {
  // 渲染进程拿到的配置不带仓库凭据；分组的写操作走专用 IPC
  ipcMain.handle('app:getConfig', () => {
    const current = getConfig();
    return {
      ...current,
      groups: current.groups.map((group) => ({ ...group, repoUrl: stripCredentials(group.repoUrl) })),
    };
  });
  ipcMain.handle('app:saveConfig', (_event, config) => {
    const current = getConfig();
    return saveConfig({ ...config, groups: current.groups });
  });
  ipcMain.handle('dialog:selectDirectory', () => selectDirectory());

  ipcMain.handle('file:list', () => listFiles());
  ipcMain.handle('file:read', (_event, name: string) => readFile(name));
  ipcMain.handle('file:create', (_event, title?: string) => createFile(title));
  ipcMain.handle('file:import', () => importFiles());
  ipcMain.handle('file:save', (_event, name: string, content: string) => saveFile(name, content));
  ipcMain.handle('file:rename', (_event, oldName: string, newTitle: string) => renameFile(oldName, newTitle));
  ipcMain.handle('file:delete', (_event, name: string) => deleteFile(name));
  ipcMain.handle('file:openFolder', () => openInFolder());

  ipcMain.handle('git:status', () => getGitStatus());
  ipcMain.handle('git:sync', (_event, message?: string) => sync(message));
  ipcMain.handle('git:resolveConflicts', (_event, choices: Record<string, string>) =>
    resolveConflicts(choices as Record<string, ConflictChoice>),
  );
  ipcMain.handle('git:abortSync', () => abortSync());
  ipcMain.handle('git:connect', (_event, url: string, branch: string) => connectRepo(url, branch));

  ipcMain.handle('shell:openExternal', (_event, url: string) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });

  registerIntegrationIpc();
}

app.whenReady().then(async () => {
  await initConfig();
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
