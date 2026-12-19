import { useState } from 'react';
import {
  Check,
  FileText,
  FolderOpen,
  GitBranch,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { GitStatus, NoteFile } from '../../types/shared';
import type { GroupView } from '../../types/integration';
import GroupPanel from './GroupPanel';

interface SidebarProps {
  files: NoteFile[];
  activeFile: string | null;
  search: string;
  onSearch: (value: string) => void;
  onNew: () => void;
  onImport: () => void;
  onOpen: (name: string) => void;
  onDelete: (name: string) => void;
  onRename: (oldName: string, newTitle: string) => void;
  onSettings: () => void;
  onSync: () => void;
  onOpenFolder: () => void;
  gitStatus: GitStatus | null;
  storageDir: string;
  busy: boolean;
  groups: GroupView[];
  activeGroupId: string | null;
  onActivateGroup: (id: string | null) => void;
  onCreateGroup: () => void;
  onImportGroup: () => void;
  onRenameGroup: (id: string, name: string) => void;
  onRenameRepo: (id: string, name: string) => void;
  onRemoveGroup: (id: string) => void;
  onShareGroup: (id: string) => void;
  onOpenRepo: (url: string) => void;
}

function relativeTime(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return '刚刚';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时前`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN');
}

export default function Sidebar({
  files,
  activeFile,
  search,
  onSearch,
  onNew,
  onImport,
  onOpen,
  onDelete,
  onRename,
  onSettings,
  onSync,
  onOpenFolder,
  gitStatus,
  storageDir,
  busy,
  groups,
  activeGroupId,
  onActivateGroup,
  onCreateGroup,
  onImportGroup,
  onRenameGroup,
  onRenameRepo,
  onRemoveGroup,
  onShareGroup,
  onOpenRepo,
}: SidebarProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const visible = files.filter((file) => file.title.toLowerCase().includes(search.trim().toLowerCase()));

  const startRename = (file: NoteFile) => {
    setRenaming(file.name);
    setDraft(file.title);
  };

  const commitRename = () => {
    if (renaming && draft.trim()) onRename(renaming, draft.trim());
    setRenaming(null);
    setDraft('');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <div className="brand__mark">M</div>
        <div className="brand__text">
          <strong>MDVault</strong>
          <span>Markdown 笔记库</span>
        </div>
        <button className="icon-btn" onClick={onSettings} title="设置">
          <Settings size={18} />
        </button>
      </div>

      <GroupPanel
        groups={groups}
        activeGroupId={activeGroupId}
        onActivate={onActivateGroup}
        onCreate={onCreateGroup}
        onImport={onImportGroup}
        onRename={onRenameGroup}
        onRenameRepo={onRenameRepo}
        onRemove={onRemoveGroup}
        onShare={onShareGroup}
        onOpenRepo={onOpenRepo}
        busy={busy}
      />

      <div className="sidebar__actions">
        <button className="btn btn--primary" onClick={onNew}>
          <Plus size={16} /> 新建笔记
        </button>
        <button className="btn btn--ghost" onClick={onImport}>
          <Upload size={16} /> 导入
        </button>
      </div>

      <div className="search-box">
        <Search size={15} />
        <input
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="搜索笔记…"
          aria-label="搜索笔记"
        />
        {search && (
          <button className="search-box__clear" onClick={() => onSearch('')} title="清除">
            <X size={14} />
          </button>
        )}
      </div>

      <div className="file-list">
        {visible.length === 0 ? (
          <div className="empty-state">
            <FileText size={28} />
            <p>{search ? '没有匹配的笔记' : '还没有笔记'}</p>
            <span>{search ? '换个关键词试试' : '点击“新建笔记”或“导入”开始'}</span>
          </div>
        ) : (
          visible.map((file) => (
            <div
              key={file.name}
              className={`file-item ${file.name === activeFile ? 'file-item--active' : ''}`}
              onClick={() => renaming !== file.name && onOpen(file.name)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onOpen(file.name);
              }}
            >
              <FileText size={16} className="file-item__icon" />
              <div className="file-item__body">
                {renaming === file.name ? (
                  <input
                    className="file-item__rename"
                    value={draft}
                    autoFocus
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitRename();
                      if (event.key === 'Escape') setRenaming(null);
                    }}
                    onClick={(event) => event.stopPropagation()}
                  />
                ) : (
                  <span className="file-item__title" onDoubleClick={() => startRename(file)}>
                    {file.title}
                  </span>
                )}
                <span className="file-item__meta">
                  {relativeTime(file.mtime)} · {(file.size / 1024).toFixed(1)} KB
                </span>
              </div>
              <div className="file-item__tools">
                <button
                  className="icon-btn icon-btn--tiny"
                  title="重命名"
                  onClick={(event) => {
                    event.stopPropagation();
                    startRename(file);
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  className="icon-btn icon-btn--tiny icon-btn--danger"
                  title="删除"
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete(file.name);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="sidebar__footer">
        <button className="folder-row" onClick={onOpenFolder} title="打开存储目录">
          <FolderOpen size={14} />
          <span>{storageDir || '未设置存储目录'}</span>
        </button>
        <div className="git-row">
          <div className="git-row__info">
            <GitBranch size={14} />
            <span>
              {gitStatus?.initialized
                ? `${gitStatus.branch}${gitStatus.hasChanges ? ' · 有未同步改动' : ''}`
                : '未连接 Git 仓库'}
            </span>
            {gitStatus?.hasChanges && <i className="dot dot--warning" />}
            {gitStatus?.initialized && !gitStatus.hasChanges && <i className="dot dot--ok" />}
          </div>
          <button className="btn btn--sync" onClick={onSync} disabled={busy} title="提交、拉取并推送">
            <RefreshCw size={14} className={busy ? 'spin' : ''} />
            {busy ? '同步中' : '同步'}
          </button>
        </div>
        {!gitStatus?.initialized && (
          <button className="git-hint" onClick={onSettings}>
            <Check size={12} /> 在设置中连接私有仓库，即可跨设备同步
          </button>
        )}
      </div>
    </aside>
  );
}
