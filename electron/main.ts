import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Tray, shell } from 'electron';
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
/** 系统托盘实例（最小化到任务栏时创建） */
let tray: Tray | null = null;
/** 真正退出（托盘菜单退出 / app.quit）时跳过关闭拦截 */
let quitting = false;
/** 防止连续触发 close 时弹出多个确认框 */
let confirmingClose = false;

/** 显示主窗口（托盘点击/恢复时） */
function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function trayIcon(): Electron.NativeImage {
  const image = nativeImage.createFromPath(path.join(app.getAppPath(), 'build', 'icon.png'));
  return image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 16, height: 16 });
}

function ensureTray(): void {
  if (tray) return;
  tray = new Tray(trayIcon());
  tray.setToolTip('MDVault - Markdown 笔记');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开 MDVault', click: showMainWindow },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('click', showMainWindow);
}

function hideToTray(): void {
  if (!mainWindow) return;
  mainWindow.hide();
  ensureTray();
}

/** 询问用户关闭方式；勾选"记住我的选择"后写入配置 */
async function confirmClose(): Promise<void> {
  if (!mainWindow || confirmingClose) return;
  confirmingClose = true;
  try {
    const { response, checkboxChecked } = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: '关闭 MDVault',
      message: '要退出 MDVault 还是最小化到任务栏？',
      detail: '最小化到任务栏后会保留在系统托盘，可随时从托盘图标恢复窗口。',
      buttons: ['最小化到任务栏', '直接退出'],
      defaultId: 0,
      cancelId: 1,
      checkboxLabel: '记住我的选择，下次不再提示',
      checkboxChecked: false,
      noLink: true,
    });
    if (checkboxChecked) {
      await saveConfig({ ...getConfig(), closeBehavior: response === 0 ? 'tray' : 'exit' });
    }
    if (response === 0) {
      hideToTray();
    } else {
      quitting = true;
      mainWindow?.close();
    }
  } finally {
    confirmingClose = false;
  }
}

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

  mainWindow.on('close', (event) => {
    if (quitting) return; // 托盘退出 / app.quit()：直接放行
    const behavior = getConfig().closeBehavior ?? 'ask';
    if (behavior === 'exit') return; // 用户设置直接退出
    event.preventDefault();
    if (behavior === 'tray') {
      hideToTray();
      return;
    }
    void confirmClose();
  });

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
    showMainWindow();
  });

  app.on('before-quit', () => {
    quitting = true;
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
