import { useMemo, useState } from 'react';
import { AlertTriangle, CloudDownload, Files, MonitorCheck, X } from 'lucide-react';
import type { ConflictChoice, ConflictFile } from '../../types/shared';

interface ConflictDialogProps {
  conflicts: ConflictFile[];
  busy: boolean;
  onResolve: (choices: Record<string, ConflictChoice>) => void;
  onCancel: () => void;
}

const CHOICES: Array<{ id: ConflictChoice; label: string; hint: string; icon: typeof MonitorCheck }> = [
  { id: 'ours', label: '保留本地', hint: '以本机版本为准，推送后覆盖云端', icon: MonitorCheck },
  { id: 'theirs', label: '下载云端', hint: '以云端版本为准，覆盖本地（本地版已存历史可找回）', icon: CloudDownload },
  { id: 'both', label: '两者都保留', hint: '本地版另存「冲突副本」，云端版本生效', icon: Files },
];

function formatTime(value: string | undefined): string {
  if (!value) return '时间未知';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '时间未知';
  return date.toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
}

/** 同步冲突逐文件决策弹窗：参考 GitHub 冲突解决 + Obsidian 冲突副本的做法 */
export default function ConflictDialog({ conflicts, busy, onResolve, onCancel }: ConflictDialogProps) {
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});

  const allChosen = useMemo(() => conflicts.every((file) => choices[file.path]), [conflicts, choices]);

  const choose = (path: string, choice: ConflictChoice) => {
    setChoices((previous) => ({ ...previous, [path]: choice }));
  };

  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div className="modal modal--conflict" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h2>
              <AlertTriangle size={18} className="conflict-icon" /> 发现同步冲突
            </h2>
            <p>
              本机与云端修改了相同的内容（{conflicts.length} 个文件）。你的改动在同步前已存为快照，
              无论选哪种方式都不会丢失数据。
            </p>
          </div>
          <button className="icon-btn" onClick={onCancel} title="取消本次同步">
            <X size={20} />
          </button>
        </div>

        <div className="modal__body">
          {conflicts.map((file) => {
            const current = choices[file.path];
            return (
              <div key={file.path} className={`conflict-item ${current ? 'conflict-item--done' : ''}`}>
                <div className="conflict-item__head">
                  <strong className="conflict-item__path">{file.path}</strong>
                  <span className="conflict-item__time">
                    本地改于 {formatTime(file.localTime)} · 云端改于 {formatTime(file.remoteTime)}
                  </span>
                </div>
                <div className="conflict-item__choices">
                  {CHOICES.map((option) => {
                    const Icon = option.icon;
                    return (
                      <button
                        key={option.id}
                        className={`choice-card ${current === option.id ? 'choice-card--active' : ''}`}
                        onClick={() => choose(file.path, option.id)}
                        disabled={busy}
                      >
                        <Icon size={15} />
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="modal__footer">
          <button className="btn btn--outline" onClick={onCancel} disabled={busy}>
            取消同步（保持本地现状）
          </button>
          <button
            className="btn btn--primary"
            onClick={() => onResolve(choices)}
            disabled={busy || !allChosen}
            title={allChosen ? '' : '请先为每个文件选择保留方式'}
          >
            {allChosen ? '完成合并并推送' : '请为每个文件选择保留方式'}
          </button>
        </div>
      </div>
    </div>
  );
}
