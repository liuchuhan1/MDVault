import { useState } from 'react';
import {
  Check,
  Cloud,
  ExternalLink,
  FolderPlus,
  GitFork,
  Layers,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import type { GroupView, ProviderId } from '../../types/integration';

interface GroupPanelProps {
  groups: GroupView[];
  activeGroupId: string | null;
  onActivate: (id: string | null) => void;
  onCreate: () => void;
  onImport: () => void;
  onRename: (id: string, name: string) => void;
  onRenameRepo: (id: string, repoName: string) => void;
  onRemove: (id: string) => void;
  onShare: (id: string) => void;
  onOpenRepo: (url: string) => void;
  busy: boolean;
}

const providerLabel: Record<ProviderId, string> = {
  github: 'GH',
  gitlab: 'GL',
  gitee: 'GT',
};

export default function GroupPanel({
  groups,
  activeGroupId,
  onActivate,
  onCreate,
  onImport,
  onRename,
  onRenameRepo,
  onRemove,
  onShare,
  onOpenRepo,
  busy,
}: GroupPanelProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const commit = () => {
    if (editing && draft.trim()) onRename(editing, draft.trim());
    setEditing(null);
    setDraft('');
  };

  return (
    <section className="group-panel">
      <div className="group-panel__head">
        <span>
          <Layers size={13} /> 笔记分组
        </span>
        <div className="group-panel__actions">
          <button className="icon-btn icon-btn--tiny" title="新建分组与仓库" onClick={onCreate} disabled={busy}>
            <Plus size={14} />
          </button>
          <button className="icon-btn icon-btn--tiny" title="导入已有专用仓库" onClick={onImport} disabled={busy}>
            <FolderPlus size={14} />
          </button>
        </div>
      </div>

      <div className="group-panel__list">
        <button
          className={`group-item ${activeGroupId === null ? 'group-item--active' : ''}`}
          onClick={() => onActivate(null)}
        >
          <Cloud size={14} />
          <span className="group-item__name">本地笔记</span>
          {activeGroupId === null && <Check size={13} />}
        </button>

        {groups.map((group) => (
          <div
            key={group.id}
            className={`group-item ${activeGroupId === group.id ? 'group-item--active' : ''}`}
            onClick={() => onActivate(group.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onActivate(group.id);
            }}
          >
            <span className={`provider-badge provider-badge--${group.provider}`}>
              {providerLabel[group.provider]}
            </span>
            <div className="group-item__body">
              {editing === group.id ? (
                <input
                  className="group-item__rename"
                  value={draft}
                  autoFocus
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={commit}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') commit();
                    if (event.key === 'Escape') setEditing(null);
                  }}
                />
              ) : (
                <span
                  className="group-item__name"
                  title="双击重命名分组"
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    setEditing(group.id);
                    setDraft(group.name);
                  }}
                >
                  {group.name}
                </span>
              )}
              <span className="group-item__repo" title={group.repoFullName}>
                {group.repoFullName}
              </span>
            </div>
            <div className="group-item__tools">
              <button
                className="icon-btn icon-btn--tiny"
                title="分享分组"
                onClick={(event) => {
                  event.stopPropagation();
                  onShare(group.id);
                }}
              >
                <Share2 size={12} />
              </button>
              <button
                className="icon-btn icon-btn--tiny"
                title="重命名仓库"
                onClick={(event) => {
                  event.stopPropagation();
                  const current = group.repoFullName.split('/')[1];
                  const next = window.prompt('输入新的仓库名称', current);
                  if (next?.trim()) onRenameRepo(group.id, next.trim());
                }}
              >
                <GitFork size={12} />
              </button>
              <button
                className="icon-btn icon-btn--tiny"
                title="打开仓库页面"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenRepo(group.webUrl);
                }}
              >
                <ExternalLink size={12} />
              </button>
              <button
                className="icon-btn icon-btn--tiny"
                title="重命名分组"
                onClick={(event) => {
                  event.stopPropagation();
                  setEditing(group.id);
                  setDraft(group.name);
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                className="icon-btn icon-btn--tiny icon-btn--danger"
                title="从软件中移除分组（保留本地文件）"
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove(group.id);
                }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}

        {groups.length === 0 && (
          <button className="group-empty" onClick={onCreate}>
            <Plus size={13} /> 创建第一个分组仓库
          </button>
        )}
      </div>
    </section>
  );
}
