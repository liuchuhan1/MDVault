import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type { AuthType, MarkedRepoInfo, ProviderConfig, ProviderId } from '../../types/integration';

interface ConnectWizardProps {
  onClose: () => void;
  onCreated: (result: { ok: boolean; message: string; data?: { id: string; name: string; repoFullName: string } }) => void;
  onToast: (kind: 'ok' | 'err' | 'info', text: string) => void;
}

type Step = 'platform' | 'auth' | 'scan' | 'form';

export default function ConnectWizard({ onClose, onCreated, onToast }: ConnectWizardProps) {
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [step, setStep] = useState<Step>('platform');
  const [providerId, setProviderId] = useState<ProviderId>('github');
  const [authType, setAuthType] = useState<AuthType>('oauth');
  const [clientId, setClientId] = useState('');
  const [token, setToken] = useState('');
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'create' | 'import'>('create');
  const [groupName, setGroupName] = useState('');
  const [importRepo, setImportRepo] = useState('');
  const [ghStatus, setGhStatus] = useState<{ installed: boolean; loggedIn: boolean } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  /** 设备码授权：外部浏览器模式下展示给用户的大号验证码 */
  const [userCode, setUserCode] = useState<{ userCode: string; verificationUri: string } | null>(null);
  /** 授权后扫描账号私有仓库中的 MDVault 专属仓库 */
  const [scanState, setScanState] = useState<{ loading: boolean; error: string; repos: MarkedRepoInfo[] }>({
    loading: false,
    error: '',
    repos: [],
  });
  const [selectedRepos, setSelectedRepos] = useState<Set<string>>(new Set());
  const [newRepoName, setNewRepoName] = useState('');
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importNote, setImportNote] = useState('');

  useEffect(() => {
    void window.api.providers().then((result) => {
      if (result.ok && result.data) setProviders(result.data);
    });
    const offProgress = window.api.onOAuthProgress((message) => setProgress(message));
    const offCode = window.api.onOAuthUserCode((info) => setUserCode(info));
    return () => {
      offProgress();
      offCode();
    };
  }, []);

  const provider = providers.find((item) => item.id === providerId);
  const canOAuth = Boolean(provider?.capabilities.oauthCreateRepo && provider?.capabilities.deviceFlow);
  const canPat = Boolean(provider?.capabilities.patCreateRepo);

  const chooseProvider = (id: ProviderId) => {
    setProviderId(id);
    const config = providers.find((item) => item.id === id);
    setAuthType(config?.capabilities.oauthCreateRepo ? 'oauth' : 'pat');
    // 预填内置公开 Client ID（官方 CLI），用户保存过的值优先
    setClientId(config?.defaultClientId ?? '');
    setProgress('');
    setUserCode(null);
    setShowAdvanced(false);
    if (id === 'github') {
      void window.api.ghDetect().then((result) => {
        if (result.ok && result.data) setGhStatus(result.data);
      });
    } else {
      setGhStatus(null);
    }
    void window.api.getClientId(id).then((result) => {
      if (result.ok && result.data) setClientId(result.data);
    });
    setStep('auth');
  };

  /** 授权成功后扫描账号下带 MDVault 标记的私有仓库 */
  const startScan = async () => {
    setScanState({ loading: true, error: '', repos: [] });
    setSelectedRepos(new Set());
    setNewRepoName('');
    try {
      const result = await window.api.scanMarkedGroups(providerId, authType);
      if (result.ok && result.data) {
        setScanState({ loading: false, error: '', repos: result.data });
        setSelectedRepos(new Set(result.data.map((item) => item.repoFullName)));
      } else {
        setScanState({ loading: false, error: result.message || '扫描失败', repos: [] });
      }
    } catch (error) {
      setScanState({ loading: false, error: error instanceof Error ? error.message : String(error), repos: [] });
    }
  };

  /** 勾选确认后逐个导入同步为分组 */
  const importSelected = async () => {
    const targets = scanState.repos.filter((item) => selectedRepos.has(item.repoFullName));
    if (!targets.length) {
      onToast('info', '请先勾选要同步的仓库');
      return;
    }
    setImporting(true);
    try {
      const failed: string[] = [];
      for (let index = 0; index < targets.length; index += 1) {
        const target = targets[index];
        setImportNote(`正在同步 ${target.repoFullName}（${index + 1}/${targets.length}）…`);
        const result = await window.api.importGroup({
          provider: providerId,
          repoFullName: target.repoFullName,
          authType,
        });
        if (!result.ok) failed.push(`${target.repoFullName}：${result.message}`);
      }
      if (!failed.length) {
        onCreated({ ok: true, message: `已同步 ${targets.length} 个分组。` });
      } else {
        onToast('err', `部分仓库同步失败：${failed.join('；')}`);
      }
    } finally {
      setImporting(false);
      setImportNote('');
    }
  };

  /** 从扫描页直接新建分组仓库；名称不填默认「工作笔记」 */
  const createFromScan = async () => {
    setCreating(true);
    try {
      const result = await window.api.createGroup({
        provider: providerId,
        groupName: newRepoName.trim() || '工作笔记',
        repoName: '',
        description: '',
        authType,
      });
      onCreated(result);
    } finally {
      setCreating(false);
    }
  };

  const doOAuth = async () => {
    if (!clientId.trim() && !provider?.defaultClientId) {
      onToast('err', '请先填写 OAuth Client ID（该平台无内置 ID）：需在平台注册 OAuth 应用后获得。');
      return;
    }
    setBusy(true);
    setUserCode(null);
    setProgress('正在请求设备验证码…');
    try {
      await window.api.saveClientId(providerId, clientId);
      const result = await window.api.oauthLogin(providerId, clientId);
      if (result.ok) {
        onToast('ok', result.message);
        setUserCode(null);
        void startScan();
        setStep('scan');
      } else {
        onToast(result.message.includes('取消') ? 'info' : 'err', result.message);
        setProgress('');
      }
    } finally {
      setBusy(false);
    }
  };

  const doCancelOAuth = async () => {
    await window.api.oauthCancel();
  };

  const copyUserCode = async () => {
    if (!userCode) return;
    try {
      await navigator.clipboard.writeText(userCode.userCode);
      onToast('ok', '验证码已复制');
    } catch {
      onToast('err', '复制失败，请手动选择复制');
    }
  };

  const doGhLogin = async () => {
    setBusy(true);
    try {
      const result = await window.api.ghLogin(providerId);
      if (result.ok) {
        onToast('ok', result.message);
        void startScan();
        setStep('scan');
      } else {
        onToast('err', result.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const doPatLogin = async () => {
    setBusy(true);
    try {
      const result = await window.api.patLogin(providerId, token, 'pat');
      if (result.ok) {
        onToast('ok', result.message);
        void startScan();
        setStep('scan');
      } else {
        onToast('err', result.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const result =
        mode === 'create'
          ? await window.api.createGroup({
              provider: providerId,
              groupName: groupName.trim() || '工作笔记',
              // 仓库名与描述留空：由后端根据分组名自动生成
              repoName: '',
              description: '',
              authType,
            })
          : await window.api.importGroup({ provider: providerId, repoFullName: importRepo, authType });
      onCreated(result);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal modal--wizard" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h2>连接 Git 仓库</h2>
            <p>创建或导入专用私有仓库，作为独立的笔记分组</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="关闭">
            <X size={20} />
          </button>
        </div>

        <div className="wizard-steps">
          <span className={step === 'platform' ? 'active' : ''}>1 平台</span>
          <span className={step === 'auth' ? 'active' : ''}>2 授权</span>
          <span className={step === 'scan' || step === 'form' ? 'active' : ''}>3 分组</span>
        </div>

        <div className="modal__body">
          {step === 'platform' && (
            <div className="provider-grid">
              {providers.map((item) => (
                <button key={item.id} className="provider-card" onClick={() => chooseProvider(item.id)}>
                  <span className={`provider-badge provider-badge--${item.id} provider-badge--lg`}>
                    {item.id === 'github' ? 'GH' : item.id === 'gitlab' ? 'GL' : 'GT'}
                  </span>
                  <strong>{item.label}</strong>
                  <small>
                    {item.capabilities.oauthCreateRepo
                      ? '支持 OAuth 弹窗自动创建'
                      : 'OAuth 不支持自动创建，使用 API Key'}
                  </small>
                  <span className="provider-card__go">选择 →</span>
                </button>
              ))}
            </div>
          )}

          {step === 'auth' && provider && (
            <div className="wizard-auth">
              <button className="back-link" onClick={() => setStep('platform')}>
                <ArrowLeft size={14} /> 更换平台
              </button>

              <div className="auth-methods">
                <button
                  className={`auth-method ${authType === 'oauth' ? 'auth-method--active' : ''}`}
                  disabled={!canOAuth}
                  onClick={() => setAuthType('oauth')}
                >
                  <ShieldCheck size={20} />
                  <strong>OAuth 浏览器授权</strong>
                  <span>
                    {canOAuth
                      ? '调用系统默认浏览器登录（可复用已登录账号），授权后自动创建私有仓库'
                      : `${provider.label} 不支持 OAuth 自动创建仓库`}
                  </span>
                </button>
                <button
                  className={`auth-method ${authType === 'pat' ? 'auth-method--active' : ''}`}
                  disabled={!canPat}
                  onClick={() => setAuthType('pat')}
                >
                  <KeyRound size={20} />
                  <strong>API Key（个人访问令牌）</strong>
                  <span>按提示勾选权限，创建后复制令牌填入</span>
                </button>
              </div>

              {authType === 'oauth' && canOAuth && (
                <div className="auth-detail">
                  <h3>设备码授权</h3>
                  <div className="permission-box permission-box--ok">
                    <p>
                      <Check size={13} /> <strong>无需注册应用</strong>
                      ：已内置{provider.clientIdSource ? `「${provider.clientIdSource}」` : '公开 Client ID'}
                      ，点下方按钮会在你的默认浏览器中打开授权页（浏览器里已登录的账号可直接使用），输入验证码即可。
                    </p>
                    {providerId === 'github' && ghStatus?.installed && ghStatus.loggedIn && (
                      <button className="btn btn--outline" onClick={() => void doGhLogin()} disabled={busy}>
                        {busy ? <Loader2 size={14} className="spin" /> : <Terminal size={14} />}
                        更快：复用本机 GitHub CLI 登录态（免弹窗）
                      </button>
                    )}
                    {providerId === 'github' && ghStatus?.installed && !ghStatus.loggedIn && (
                      <p className="permission-hint">
                        本机已安装 GitHub CLI 但未登录；在终端执行 gh auth login 后可一键复用。
                      </p>
                    )}
                  </div>
                  {!busy && (
                    <button className="btn btn--primary" onClick={() => void doOAuth()}>
                      <ShieldCheck size={15} />
                      打开浏览器完成授权
                    </button>
                  )}

                  {busy && userCode && (
                    <div className="oauth-code-box">
                      <span className="oauth-code-box__label">第 1 步：在浏览器授权页输入这个验证码</span>
                      <div className="oauth-code-box__code">{userCode.userCode}</div>
                      <div className="oauth-code-box__actions">
                        <button className="btn btn--outline btn--small" onClick={() => void copyUserCode()}>
                          <Copy size={13} /> 复制验证码
                        </button>
                        <button
                          className="btn btn--outline btn--small"
                          onClick={() => void window.api.openExternal(userCode.verificationUri)}
                        >
                          <ExternalLink size={13} /> 手动打开授权页
                        </button>
                      </div>
                      <p className="permission-hint">
                        已使用你的系统默认浏览器打开授权页（可直接使用浏览器中已登录的账号）；授权完成后这里会自动进入下一步。
                      </p>
                    </div>
                  )}

                  {busy && (
                    <button className="btn btn--outline" onClick={() => void doCancelOAuth()}>
                      <X size={14} /> 取消授权
                    </button>
                  )}

                  {progress && <div className="auth-progress">{progress}</div>}
                  <button className="toggle-advanced" onClick={() => setShowAdvanced((value) => !value)}>
                    {showAdvanced ? '收起高级选项' : '使用自己注册的 OAuth 应用（高级）'}
                  </button>
                  {showAdvanced && (
                    <>
                      <label className="field-label">OAuth Client ID</label>
                      <input
                        className="input"
                        value={clientId}
                        onChange={(event) => setClientId(event.target.value)}
                        placeholder={`留空则使用内置${provider.clientIdSource ?? '公开 Client ID'}`}
                      />
                      <button
                        className="btn btn--outline"
                        onClick={() => provider && void window.api.openExternal(provider.oauthAppUrl)}
                      >
                        <ExternalLink size={14} /> 打开 {provider?.label ?? '平台'} 的 OAuth 应用注册页
                      </button>
                      <p className="permission-hint">
                        注册时应用类型选择「桌面应用 / TV 和设备」即可，无需回调地址与 Client Secret。
                      </p>
                    </>
                  )}
                </div>
              )}

              {authType === 'pat' && (
                <div className="auth-detail">
                  <h3>配置 API Key</h3>
                  <div className="permission-box">
                    <p>创建令牌时请勾选以下权限（已为你生成带参数的创建页面）：</p>
                    <div className="permission-tags">
                      {provider.capabilities.patScopes.map((scope) => (
                        <span key={scope} className="permission-tag">
                          <Check size={11} /> {scope}
                        </span>
                      ))}
                    </div>
                    <button
                      className="btn btn--outline"
                      onClick={() => void window.api.openExternal(provider.tokenCreateUrl)}
                    >
                      <ExternalLink size={14} /> 打开令牌创建页面
                    </button>
                    <p className="permission-hint">在平台点击创建并复制令牌，粘贴到下方输入框即可。</p>
                  </div>
                  <input
                    className="input"
                    type="password"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    placeholder="粘贴 API Key"
                  />
                  <button className="btn btn--primary" onClick={() => void doPatLogin()} disabled={busy || !token.trim()}>
                    {busy ? <Loader2 size={15} className="spin" /> : <KeyRound size={15} />}
                    验证并继续
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 'scan' && (
            <div className="wizard-form">
              <button className="back-link" onClick={() => setStep('auth')}>
                <ArrowLeft size={14} /> 更换授权方式
              </button>

              <h3>选择要同步的专属仓库</h3>

              {scanState.loading && (
                <div className="scan-status">
                  <Loader2 size={15} className="spin" /> 正在扫描账号下的私有仓库…
                </div>
              )}

              {!scanState.loading && scanState.error && (
                <div className="scan-status">
                  <span className="scan-status__err">扫描失败：{scanState.error}</span>
                  <button className="btn btn--outline btn--small" onClick={() => void startScan()}>
                    <RefreshCw size={13} /> 重试
                  </button>
                </div>
              )}

              {!scanState.loading && !scanState.error && scanState.repos.length > 0 && (
                <>
                  <div className="scan-list">
                    {scanState.repos.map((repo) => (
                      <label key={repo.repoFullName} className="scan-item">
                        <input
                          type="checkbox"
                          checked={selectedRepos.has(repo.repoFullName)}
                          onChange={(event) => {
                            const next = new Set(selectedRepos);
                            if (event.target.checked) next.add(repo.repoFullName);
                            else next.delete(repo.repoFullName);
                            setSelectedRepos(next);
                          }}
                        />
                        <span className="scan-item__name">
                          {repo.groupName ?? repo.repoFullName.split('/')[1]}
                        </span>
                        <span className="scan-item__repo">{repo.repoFullName}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    className="btn btn--primary btn--block"
                    onClick={() => void importSelected()}
                    disabled={importing || creating || selectedRepos.size === 0}
                  >
                    {importing ? <Loader2 size={15} className="spin" /> : <GitBranch size={15} />}
                    {importing ? importNote || '同步中…' : `确定并同步分组（${selectedRepos.size}）`}
                  </button>
                  {importing && <div className="auth-progress">{importNote}</div>}
                </>
              )}

              {!scanState.loading && !scanState.error && scanState.repos.length === 0 && (
                <div className="wizard-note">
                  <Check size={13} /> 账号下未发现带 MDVault 标记的私有仓库，需要新建一个分组仓库才能开始同步。
                </div>
              )}

              <div className="scan-divider">或新建分组仓库{scanState.repos.length > 0 ? '（可选）' : ''}</div>
              <label className="field-label">分组名称</label>
              <input
                className="input"
                value={newRepoName}
                onChange={(event) => setNewRepoName(event.target.value)}
                placeholder="不填则默认为「工作笔记」"
              />
              <button
                className={`btn btn--block ${scanState.repos.length === 0 ? 'btn--primary' : 'btn--outline'}`}
                onClick={() => void createFromScan()}
                disabled={importing || creating}
              >
                {creating ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
                {creating ? '正在自动创建私有仓库…' : '新建仓库分组'}
              </button>

              <button className="toggle-advanced" onClick={() => setStep('form')}>
                高级：手动填写仓库名新建 / 按 owner/repo 导入
              </button>
            </div>
          )}

          {step === 'form' && (
            <div className="wizard-form">
              <button className="back-link" onClick={() => setStep('auth')}>
                <ArrowLeft size={14} /> 更换授权方式
              </button>

              {mode === 'create' ? (
                <>
                  <label className="field-label">分组名称</label>
                  <input
                    className="input"
                    value={groupName}
                    onChange={(event) => setGroupName(event.target.value)}
                    placeholder="不填则默认为「工作笔记」"
                    autoFocus
                  />
                  <div className="wizard-note">
                    <Lock size={13} /> 点击下方按钮即全自动完成：创建私有仓库 → 写入专用标记 →
                    首次提交并推送。仓库名与描述将根据分组名自动生成。
                  </div>
                  <button
                    className="btn btn--primary btn--block"
                    onClick={() => void submit()}
                    disabled={busy}
                  >
                    {busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
                    {busy ? '正在自动创建私有仓库…' : '一键创建私有仓库'}
                  </button>
                </>
              ) : (
                <>
                  <label className="field-label">仓库标识</label>
                  <input
                    className="input"
                    value={importRepo}
                    onChange={(event) => setImportRepo(event.target.value)}
                    placeholder="owner/repo"
                    autoFocus
                  />
                  <div className="wizard-note">
                    <Lock size={13} /> 仅可导入带 MDVault 标记的本软件专用仓库，普通仓库会被拒绝。
                  </div>
                  <button
                    className="btn btn--primary btn--block"
                    onClick={() => void submit()}
                    disabled={busy || !importRepo.trim()}
                  >
                    {busy ? <Loader2 size={15} className="spin" /> : <GitBranch size={15} />}
                    {busy ? '处理中…' : '校验标记并导入'}
                  </button>
                </>
              )}

              <button
                className="toggle-advanced"
                onClick={() => setMode(mode === 'create' ? 'import' : 'create')}
              >
                {mode === 'create'
                  ? '已有专用仓库？切换到导入（高级）'
                  : '返回：一键新建私有仓库'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
