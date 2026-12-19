import { useEffect, useState } from 'react';
import { Loader2, Search, Share2, UserPlus, X } from 'lucide-react';
import type { Collaborator, PlatformUser } from '../../types/integration';

interface ShareModalProps {
  groupId: string;
  groupName: string;
  onClose: () => void;
  onToast: (kind: 'ok' | 'err' | 'info', text: string) => void;
}

export default function ShareModal({ groupId, groupName, onClose, onToast }: ShareModalProps) {
  const [keyword, setKeyword] = useState('');
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [permission, setPermission] = useState<'read' | 'write'>('read');
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);

  const loadCollaborators = async () => {
    const result = await window.api.collaborators(groupId);
    if (result.ok && result.data) setCollaborators(result.data);
  };

  useEffect(() => {
    void loadCollaborators();
  }, [groupId]);

  const search = async () => {
    if (keyword.trim().length < 2) {
      onToast('info', '请输入至少 2 个字符搜索用户。');
      return;
    }
    setSearching(true);
    try {
      const result = await window.api.findUsers(groupId, keyword);
      if (result.ok && result.data) setUsers(result.data);
      else onToast('err', result.message);
    } finally {
      setSearching(false);
    }
  };

  const share = async () => {
    if (!selected) {
      onToast('info', '请先选择一个用户。');
      return;
    }
    setBusy(true);
    try {
      const result = await window.api.shareGroup(groupId, selected, permission);
      onToast(result.ok ? 'ok' : 'err', result.message);
      if (result.ok) {
        setSelected('');
        setKeyword('');
        setUsers([]);
        await loadCollaborators();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h2>分享笔记分组</h2>
            <p>将「{groupName}」共享给其他用户</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="modal__body">
          <section className="settings-section">
            <h3>查找用户</h3>
            <div className="setting-row">
              <input
                className="input"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void search();
                }}
                placeholder="输入用户名或邮箱前缀"
              />
              <button className="btn btn--ghost" onClick={() => void search()} disabled={searching}>
                {searching ? <Loader2 size={15} className="spin" /> : <Search size={15} />} 搜索
              </button>
            </div>

            {users.length > 0 && (
              <div className="user-results">
                {users.map((user) => (
                  <button
                    key={`${user.id}-${user.username}`}
                    className={`user-result ${selected === user.username ? 'user-result--active' : ''}`}
                    onClick={() => setSelected(user.username)}
                  >
                    {user.avatarUrl ? (
                      <img src={user.avatarUrl} alt="" />
                    ) : (
                      <span className="user-avatar">{user.username.slice(0, 1).toUpperCase()}</span>
                    )}
                    <span className="user-result__info">
                      <strong>{user.username}</strong>
                      {user.name && <small>{user.name}</small>}
                    </span>
                    {selected === user.username && <span className="user-result__check">已选</span>}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="settings-section">
            <h3>访问权限</h3>
            <div className="segmented segmented--small">
              <button className={permission === 'read' ? 'active' : ''} onClick={() => setPermission('read')}>
                只读
              </button>
              <button className={permission === 'write' ? 'active' : ''} onClick={() => setPermission('write')}>
                可编辑
              </button>
            </div>
            <button className="btn btn--primary btn--block" onClick={() => void share()} disabled={busy || !selected}>
              {busy ? <Loader2 size={15} className="spin" /> : <UserPlus size={15} />}
              邀请 {selected ? `@${selected}` : '用户'}
            </button>
          </section>

          <section className="settings-section">
            <h3>已有协作者</h3>
            {collaborators.length === 0 ? (
              <p className="settings-hint">暂无协作者。</p>
            ) : (
              <div className="collaborator-list">
                {collaborators.map((person) => (
                  <div key={person.username} className="collaborator-row">
                    <Share2 size={13} />
                    <span>{person.username}</span>
                    <em>{person.permission === 'write' ? '可编辑' : '只读'}</em>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
