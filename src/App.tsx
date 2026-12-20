import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Columns2,
  Eye,
  FileText,
  Moon,
  PenLine,
  RefreshCw,
  Save,
  Sun,
} from 'lucide-react';
import Sidebar from './components/Sidebar';
import EditorPane from './components/EditorPane';
import PreviewPane from './components/PreviewPane';
import SettingsModal from './components/SettingsModal';
import ConnectWizard from './components/ConnectWizard';
import ShareModal from './components/ShareModal';
import ConflictDialog from './components/ConflictDialog';
import { countWords } from './utils/markdown';
import type { AppConfig, ConflictChoice, ConflictFile, GitStatus, NoteFile, SyncResult } from '../types/shared';
import type { GroupView } from '../types/integration';

type ViewMode = 'edit' | 'split' | 'preview';
type ToastKind = 'ok' | 'err' | 'info';

interface Toast {
  kind: ToastKind;
  text: string;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [files, setFiles] = useState<NoteFile[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [search, setSearch] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [groups, setGroups] = useState<GroupView[]>([]);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<{ id: string; name: string } | null>(null);
  /** 同步冲突待决策文件；非 null 时显示冲突弹窗 */
  const [conflicts, setConflicts] = useState<ConflictFile[] | null>(null);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<{ name: string; content: string } | null>(null);
  const loadedRef = useRef(false);

  const showToast = useCallback((kind: ToastKind, text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (config) document.documentElement.dataset.theme = config.theme;
  }, [config]);

  /** 立即把待保存的内容写入磁盘 */
  const flushSave = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!pending) return;

    try {
      const updated = await window.api.saveFile(pending.name, pending.content);
      setSavedContent(pending.content);
      setFiles((previous) => previous.map((file) => (file.name === updated.name ? updated : file)));
      setDirty(false);
    } catch (error) {
      showToast('err', `保存失败：${messageOf(error)}`);
    }
  }, [showToast]);

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;

    (async () => {
      try {
        const loadedConfig = await window.api.getConfig();
        setConfig(loadedConfig);
        document.documentElement.dataset.theme = loadedConfig.theme;

        const groupResult = await window.api.listGroups();
        if (groupResult.ok && groupResult.data) setGroups(groupResult.data);

        const list = await window.api.listFiles();
        setFiles(list);
        if (list.length > 0) {
          const first = list[0].name;
          const text = await window.api.readFile(first);
          setActiveFile(first);
          setContent(text);
          setSavedContent(text);
        }

        const status = await window.api.getGitStatus();
        setGitStatus(status);

        if (loadedConfig.syncOnStartup && loadedConfig.gitRepoUrl) {
          const result = await window.api.sync();
          if (result.conflicts?.length) {
            setConflicts(result.conflicts);
            showToast('info', result.message);
          } else {
            showToast(result.ok ? 'ok' : 'err', result.message);
          }
          const [refreshedFiles, refreshedStatus] = await Promise.all([
            window.api.listFiles(),
            window.api.getGitStatus(),
          ]);
          setFiles(refreshedFiles);
          setGitStatus(refreshedStatus);
        }
      } catch (error) {
        showToast('err', `初始化失败：${messageOf(error)}`);
      }
    })();
  }, [showToast]);

  // 窗口关闭前尽量把待保存内容落盘
  useEffect(() => {
    const onBeforeUnload = () => {
      void flushSave();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushSave]);

  // 输入后防抖自动保存
  useEffect(() => {
    if (!activeFile || content === savedContent) return;
    pendingRef.current = { name: activeFile, content };
    setDirty(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flushSave(), 700);
  }, [content, activeFile, savedContent, flushSave]);

  const openFile = useCallback(
    async (name: string) => {
      await flushSave();
      try {
        const text = await window.api.readFile(name);
        setActiveFile(name);
        setContent(text);
        setSavedContent(text);
        setDirty(false);
        setEditingTitle(false);
      } catch (error) {
        showToast('err', `打开失败：${messageOf(error)}`);
      }
    },
    [flushSave, showToast],
  );

  const refreshAfterChange = useCallback(async () => {
    const [list, status] = await Promise.all([window.api.listFiles(), window.api.getGitStatus()]);
    setFiles(list);
    setGitStatus(status);
    return list;
  }, []);

  const handleNew = async () => {
    try {
      await flushSave();
      const created = await window.api.createFile();
      await refreshAfterChange();
      await openFile(created.name);
      showToast('ok', `已创建「${created.title}」`);
    } catch (error) {
      showToast('err', `新建失败：${messageOf(error)}`);
    }
  };

  const handleImport = async () => {
    try {
      await flushSave();
      const imported = await window.api.importFiles();
      if (imported.length === 0) return;
      await refreshAfterChange();
      await openFile(imported[0].name);
      showToast('ok', `已导入 ${imported.length} 个文件`);
    } catch (error) {
      showToast('err', `导入失败：${messageOf(error)}`);
    }
  };

  const handleDelete = async (name: string) => {
    if (!window.confirm(`确定删除「${name.replace(/\.md$/i, '')}」吗？此操作不可撤销。`)) return;
    try {
      await flushSave();
      await window.api.deleteFile(name);
      const list = await refreshAfterChange();
      if (activeFile === name) {
        const next = list[0];
        if (next) {
          const text = await window.api.readFile(next.name);
          setActiveFile(next.name);
          setContent(text);
          setSavedContent(text);
        } else {
          setActiveFile(null);
          setContent('');
          setSavedContent('');
        }
        setDirty(false);
      }
      showToast('ok', '笔记已删除');
    } catch (error) {
      showToast('err', `删除失败：${messageOf(error)}`);
    }
  };

  const handleRename = async (oldName: string, newTitle: string) => {
    try {
      await flushSave();
      const updated = await window.api.renameFile(oldName, newTitle);
      await refreshAfterChange();
      if (activeFile === oldName) setActiveFile(updated.name);
      setTitleDraft(updated.title);
      showToast('ok', `已重命名为「${updated.title}」`);
    } catch (error) {
      showToast('err', `重命名失败：${messageOf(error)}`);
    }
  };

  const handleSaveNow = async () => {
    await flushSave();
    showToast('ok', '已保存到本地');
  };

  const handleSync = async () => {
    setBusy(true);
    try {
      await flushSave();
      const result: SyncResult = await window.api.sync();
      if (result.conflicts?.length) {
        setConflicts(result.conflicts);
        showToast('info', result.message);
      } else {
        showToast(result.ok ? 'ok' : 'err', result.message);
      }
      await refreshAfterChange();
    } catch (error) {
      showToast('err', `同步失败：${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  /** 冲突弹窗确认：逐文件保留方式已选定，完成后自动合并推送 */
  const handleResolveConflicts = async (choices: Record<string, ConflictChoice>) => {
    setBusy(true);
    try {
      const result = await window.api.resolveConflicts(choices);
      showToast(result.ok ? 'ok' : 'err', result.message);
      if (result.ok) setConflicts(null);
      await refreshAfterChange();
    } catch (error) {
      showToast('err', `处理冲突失败：${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  /** 冲突弹窗取消：回滚合并状态，本地保持快照内容 */
  const handleAbortSync = async () => {
    setBusy(true);
    try {
      const result = await window.api.abortSync();
      showToast('info', result.message);
      setConflicts(null);
      await refreshAfterChange();
    } catch (error) {
      showToast('err', `取消同步失败：${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async (url: string, branch: string): Promise<SyncResult> => {
    const result = await window.api.connectRepo(url, branch);
    showToast(result.ok ? 'ok' : 'err', result.message);
    setConfig(await window.api.getConfig());
    setGitStatus(await window.api.getGitStatus());
    return result;
  };

  const handleSaveConfig = async (draft: AppConfig) => {
    try {
      await flushSave();
      const dirChanged = Boolean(config && config.storageDir !== draft.storageDir);
      const next = await window.api.saveConfig(draft);
      setConfig(next);
      document.documentElement.dataset.theme = next.theme;
      setSettingsOpen(false);

      if (dirChanged) {
        const list = await window.api.listFiles();
        setFiles(list);
        if (list.length > 0) {
          const text = await window.api.readFile(list[0].name);
          setActiveFile(list[0].name);
          setContent(text);
          setSavedContent(text);
        } else {
          setActiveFile(null);
          setContent('');
          setSavedContent('');
        }
        setDirty(false);
      }
      showToast('ok', '设置已保存');
    } catch (error) {
      showToast('err', `保存设置失败：${messageOf(error)}`);
    }
  };

  const loadGroups = useCallback(async () => {
    const result = await window.api.listGroups();
    if (result.ok && result.data) setGroups(result.data);
  }, []);

  /** 切换分组/存储目录后重新加载当前工作目录的笔记与 Git 状态 */
  const reloadWorkspace = useCallback(async () => {
    await flushSave();
    const list = await window.api.listFiles();
    const first = list[0];
    const text = first ? await window.api.readFile(first.name) : '';
    setFiles(list);
    setActiveFile(first?.name ?? null);
    setContent(text);
    setSavedContent(text);
    setDirty(false);
    setGitStatus(await window.api.getGitStatus());
  }, [flushSave]);

  const handleActivateGroup = async (id: string | null) => {
    setBusy(true);
    try {
      const result = await window.api.activateGroup(id);
      showToast(result.ok ? 'ok' : 'err', result.message);
      if (result.ok) {
        await loadGroups();
        await reloadWorkspace();
        setConfig(await window.api.getConfig());
      }
    } finally {
      setBusy(false);
    }
  };

  const handleWizardCreated = async (result: {
    ok: boolean;
    message: string;
    data?: { id: string; name: string; repoFullName: string };
  }) => {
    showToast(result.ok ? 'ok' : 'err', result.message);
    if (!result.ok) return;
    setWizardOpen(false);
    await loadGroups();
    setConfig(await window.api.getConfig());
    await reloadWorkspace();
  };

  const handleRenameGroup = async (id: string, name: string) => {
    const result = await window.api.renameGroup(id, name);
    showToast(result.ok ? 'ok' : 'err', result.message);
    if (result.ok) await loadGroups();
  };

  const handleRenameRepo = async (id: string, name: string) => {
    const result = await window.api.renameGroupRepo(id, name);
    showToast(result.ok ? 'ok' : 'err', result.message);
    if (result.ok) {
      await loadGroups();
      setConfig(await window.api.getConfig());
    }
  };

  const handleRemoveGroup = async (id: string) => {
    if (!window.confirm('确定从软件中移除该分组吗？本地笔记文件会保留，不会删除。')) return;
    const result = await window.api.removeGroup(id);
    showToast(result.ok ? 'ok' : 'err', result.message);
    if (result.ok) {
      await loadGroups();
      await reloadWorkspace();
      setConfig(await window.api.getConfig());
    }
  };

  const commitTitle = () => {
    if (activeFile && titleDraft.trim() && titleDraft.trim() !== activeFile.replace(/\.md$/i, '')) {
      void handleRename(activeFile, titleDraft.trim());
    }
    setEditingTitle(false);
  };

  const activeTitle = activeFile?.replace(/\.md$/i, '') ?? '';
  const stats = countWords(content);
  const theme = config?.theme ?? 'light';

  return (
    <div className="app">
      <Sidebar
        files={files}
        activeFile={activeFile}
        search={search}
        onSearch={setSearch}
        onNew={() => void handleNew()}
        onImport={() => void handleImport()}
        onOpen={(name) => void openFile(name)}
        onDelete={(name) => void handleDelete(name)}
        onRename={(oldName, newTitle) => void handleRename(oldName, newTitle)}
        onSettings={() => setSettingsOpen(true)}
        onSync={() => void handleSync()}
        onOpenFolder={() => void window.api.openInFolder()}
        gitStatus={gitStatus}
        storageDir={config?.storageDir ?? ''}
        busy={busy}
        groups={groups}
        activeGroupId={config?.activeGroupId ?? null}
        onActivateGroup={(id) => void handleActivateGroup(id)}
        onCreateGroup={() => setWizardOpen(true)}
        onImportGroup={() => setWizardOpen(true)}
        onRenameGroup={(id, name) => void handleRenameGroup(id, name)}
        onRenameRepo={(id, name) => void handleRenameRepo(id, name)}
        onRemoveGroup={(id) => void handleRemoveGroup(id)}
        onShareGroup={(id) => {
          const group = groups.find((item) => item.id === id);
          if (group) setShareTarget({ id, name: group.name });
        }}
        onOpenRepo={(url) => void window.api.openExternal(url)}
      />

      <main className="workspace">
        <header className="topbar">
          <div className="topbar__title">
            <FileText size={17} />
            {editingTitle ? (
              <input
                className="title-input"
                value={titleDraft}
                autoFocus
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitTitle();
                  if (event.key === 'Escape') setEditingTitle(false);
                }}
              />
            ) : (
              <button
                className="title-button"
                onClick={() => {
                  setTitleDraft(activeTitle);
                  setEditingTitle(true);
                }}
                disabled={!activeFile}
                title="点击重命名"
              >
                {activeTitle || '未选择笔记'}
              </button>
            )}
            {dirty && <span className="dirty-indicator" title="有未保存的改动" />}
          </div>

          <div className="topbar__right">
            <div className="segmented">
              <button
                className={viewMode === 'edit' ? 'active' : ''}
                onClick={() => setViewMode('edit')}
                title="仅编辑"
              >
                <PenLine size={14} /> 编辑
              </button>
              <button
                className={viewMode === 'split' ? 'active' : ''}
                onClick={() => setViewMode('split')}
                title="编辑与预览分屏"
              >
                <Columns2 size={14} /> 分屏
              </button>
              <button
                className={viewMode === 'preview' ? 'active' : ''}
                onClick={() => setViewMode('preview')}
                title="仅预览"
              >
                <Eye size={14} /> 预览
              </button>
            </div>
            <div className="topbar__divider" />
            <button className="icon-btn" onClick={() => void handleSaveNow()} title="立即保存">
              <Save size={17} />
            </button>
            <button className="icon-btn" onClick={() => void handleSync()} disabled={busy} title="同步到 Git 仓库">
              <RefreshCw size={17} className={busy ? 'spin' : ''} />
            </button>
            <button
              className="icon-btn"
              onClick={() => {
                if (!config) return;
                void handleSaveConfig({ ...config, theme: config.theme === 'light' ? 'dark' : 'light' });
              }}
              title={theme === 'light' ? '切换到深色' : '切换到浅色'}
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>

        <div className={`content content--${viewMode}`}>
          {viewMode !== 'preview' && (
            <section className="pane pane--editor">
              {activeFile ? (
                <EditorPane value={content} onChange={setContent} theme={theme} />
              ) : (
                <div className="placeholder">
                  <FileText size={44} />
                  <h2>开始你的第一篇笔记</h2>
                  <p>从左侧新建或导入 Markdown 文件</p>
                </div>
              )}
            </section>
          )}
          {viewMode !== 'edit' && (
            <section className="pane pane--preview">
              {activeFile ? (
                <PreviewPane source={content} theme={theme} />
              ) : (
                <div className="placeholder">
                  <Eye size={44} />
                  <h2>渲染预览</h2>
                  <p>选择一篇笔记后在这里查看效果</p>
                </div>
              )}
            </section>
          )}
        </div>

        <footer className="statusbar">
          <div className="statusbar__left">
            <span className={dirty ? 'status-dot status-dot--dirty' : 'status-dot status-dot--saved'} />
            {dirty ? '未保存' : '已保存'}
            <span className="statusbar__sep">|</span>
            <Circle size={10} />
            {stats.lines} 行 · {stats.chars} 字符
          </div>
          <div className="statusbar__right">
            {activeFile && <span>{activeFile}</span>}
            <span className="statusbar__sep">|</span>
            {gitStatus?.initialized ? (
              <>
                <Check size={13} />
                {gitStatus.branch}
                {gitStatus.hasChanges ? ' · 待同步' : ' · 已同步'}
              </>
            ) : (
              <span>本地模式（未连接 Git）</span>
            )}
          </div>
        </footer>
      </main>

      {settingsOpen && config && (
        <SettingsModal
          config={config}
          gitStatus={gitStatus}
          onClose={() => setSettingsOpen(false)}
          onSave={(draft) => void handleSaveConfig(draft)}
          onConnect={handleConnect}
        />
      )}

      {wizardOpen && (
        <ConnectWizard
          onClose={() => setWizardOpen(false)}
          onCreated={(result) => void handleWizardCreated(result)}
          onToast={(kind, text) => showToast(kind, text)}
        />
      )}

      {shareTarget && (
        <ShareModal
          groupId={shareTarget.id}
          groupName={shareTarget.name}
          onClose={() => setShareTarget(null)}
          onToast={(kind, text) => showToast(kind, text)}
        />
      )}

      {conflicts && conflicts.length > 0 && (
        <ConflictDialog
          conflicts={conflicts}
          busy={busy}
          onResolve={(choices) => void handleResolveConflicts(choices)}
          onCancel={() => void handleAbortSync()}
        />
      )}

      {toast && (
        <div className={`toast toast--${toast.kind}`}>
          {toast.kind === 'ok' ? <Check size={16} /> : <Circle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
