import { useEffect, useState } from 'react';
import { FolderOpen, GitBranch, Link2, Save, X } from 'lucide-react';
import type { AppConfig, GitStatus, SyncResult } from '../../types/shared';

interface SettingsModalProps {
  config: AppConfig;
  gitStatus: GitStatus | null;
  onClose: () => void;
  onSave: (config: AppConfig) => void;
  onConnect: (url: string, branch: string) => Promise<SyncResult>;
}

export default function SettingsModal({ config, gitStatus, onClose, onSave, onConnect }: SettingsModalProps) {
  const [draft, setDraft] = useState<AppConfig>(config);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const update = <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };

  const chooseDirectory = async () => {
    const directory = await window.api.selectDirectory();
    if (directory) update('storageDir', directory);
  };

  const connect = async () => {
    setConnecting(true);
    try {
      await onConnect(draft.gitRepoUrl, draft.gitBranch);
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h2>设置</h2>
            <p>配置存储目录与跨设备同步</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="modal__body">
          <section className="settings-section">
            <h3>存储目录</h3>
            <p className="settings-hint">所有 Markdown 文件都保存在此独立目录，切换目录会重新加载笔记列表。</p>
            <div className="setting-row">
              <input className="input" value={draft.storageDir} readOnly />
              <button className="btn btn--ghost" onClick={chooseDirectory}>
                <FolderOpen size={15} /> 选择
              </button>
            </div>
          </section>

          <section className="settings-section">
            <h3>私有 Git 仓库同步</h3>
            <p className="settings-hint">
              支持 GitHub / GitLab / Gitee 等私有仓库，建议使用 HTTPS + 个人访问令牌，或已配置的 SSH 密钥。
            </p>
            <div className="setting-row setting-row--stack">
              <label>仓库地址</label>
              <div className="input-with-icon">
                <Link2 size={15} />
                <input
                  className="input"
                  value={draft.gitRepoUrl}
                  onChange={(event) => update('gitRepoUrl', event.target.value)}
                  placeholder="git@github.com:user/notes.git 或 https://github.com/user/notes.git"
                />
              </div>
            </div>
            <div className="setting-row setting-row--stack">
              <label>同步分支</label>
              <div className="input-with-icon">
                <GitBranch size={15} />
                <input
                  className="input"
                  value={draft.gitBranch}
                  onChange={(event) => update('gitBranch', event.target.value)}
                  placeholder="main"
                />
              </div>
            </div>
            <div className="setting-row">
              <button className="btn btn--outline" onClick={connect} disabled={connecting || !draft.gitRepoUrl.trim()}>
                <Link2 size={15} /> {connecting ? '连接中…' : '连接 / 重新连接仓库'}
              </button>
              {gitStatus?.initialized && (
                <span className="badge badge--ok">
                  已连接 · {gitStatus.branch} · {gitStatus.lastCommit ? gitStatus.lastCommit.hash : '无提交'}
                </span>
              )}
            </div>
          </section>

          <section className="settings-section">
            <h3>提交与偏好</h3>
            <div className="setting-grid">
              <div className="setting-row setting-row--stack">
                <label>提交作者名称</label>
                <input
                  className="input"
                  value={draft.authorName}
                  onChange={(event) => update('authorName', event.target.value)}
                />
              </div>
              <div className="setting-row setting-row--stack">
                <label>提交作者邮箱</label>
                <input
                  className="input"
                  value={draft.authorEmail}
                  onChange={(event) => update('authorEmail', event.target.value)}
                />
              </div>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.syncOnStartup}
                onChange={(event) => update('syncOnStartup', event.target.checked)}
              />
              <span>启动时自动同步</span>
            </label>
            <div className="setting-row setting-row--stack">
              <label>界面主题</label>
              <div className="segmented segmented--small">
                <button
                  className={draft.theme === 'light' ? 'active' : ''}
                  onClick={() => update('theme', 'light')}
                >
                  浅色
                </button>
                <button
                  className={draft.theme === 'dark' ? 'active' : ''}
                  onClick={() => update('theme', 'dark')}
                >
                  深色
                </button>
              </div>
            </div>
            <div className="setting-row setting-row--stack">
              <label>点击关闭按钮时</label>
              <div className="segmented segmented--small">
                <button
                  className={draft.closeBehavior === 'ask' ? 'active' : ''}
                  onClick={() => update('closeBehavior', 'ask')}
                >
                  每次询问
                </button>
                <button
                  className={draft.closeBehavior === 'tray' ? 'active' : ''}
                  onClick={() => update('closeBehavior', 'tray')}
                >
                  最小化到任务栏
                </button>
                <button
                  className={draft.closeBehavior === 'exit' ? 'active' : ''}
                  onClick={() => update('closeBehavior', 'exit')}
                >
                  直接退出
                </button>
              </div>
            </div>
          </section>
        </div>

        <div className="modal__footer">
          <span className="modal__note">修改存储目录后请点击保存以重新加载笔记。</span>
          <div className="modal__buttons">
            <button className="btn btn--ghost" onClick={onClose}>
              取消
            </button>
            <button className="btn btn--primary" onClick={() => onSave(draft)}>
              <Save size={15} /> 保存设置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
