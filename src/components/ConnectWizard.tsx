import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type { AuthType, ProviderConfig, ProviderId } from '../../types/integration';

interface ConnectWizardProps {
  onClose: () => void;
  onCreated: (result: { ok: boolean; message: string; data?: { id: string; name: string; repoFullName: string } }) => void;
  onToast: (kind: 'ok' | 'err' | 'info', text: string) => void;
}

type Step = 'platform' | 'auth' | 'form';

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
  const [repoName, setRepoName] = useState('');
  const [description, setDescription] = useState('');
  const [importRepo, setImportRepo] = useState('');
  const [ghStatus, setGhStatus] = useState<{ installed: boolean; loggedIn: boolean } | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    void window.api.providers().then((result) => {
      if (result.ok && result.data) setProviders(result.data);
    });
    const off = window.api.onOAuthProgress((message) => setProgress(message));
    return off;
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

  const doOAuth = async () => {
    if (!clientId.trim() && !provider?.defaultClientId) {
      onToast('err', '请先填写 OAuth Client ID（该平台无内置 ID）：需在平台注册 OAuth 应用后获得。');
      return;
    }
    setBusy(true);
    setProgress('正在发起授权…');
    try {
      await window.api.saveClientId(providerId, clientId);
      const result = await window.api.oauthLogin(providerId, clientId);
      if (result.ok) {
        onToast('ok', result.message);
        setStep('form');
      } else {
        onToast('err', result.message);
        setProgress('');
      }
    } finally {
      setBusy(false);
    }
  };

  const doGhLogin = async () => {
    setBusy(true);
    try {
      const result = await window.api.ghLogin(providerId);
      if (result.ok) {
        onToast('ok', result.message);
        setStep('form');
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
        setStep('form');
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
              groupName,
              repoName,
              description,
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
          <span className={step === 'form' ? 'active' : ''}>3 分组</span>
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
                  <strong>OAuth 弹窗授权</strong>
                  <span>
                    {canOAuth
                      ? '弹窗登录并授权，自动创建私有仓库'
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
                      ，直接点下方按钮，在弹窗中输入验证码完成授权即可。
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
                  <button className="btn btn--primary" onClick={() => void doOAuth()} disabled={busy}>
                    {busy ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />}
                    {busy ? '等待授权…' : '打开授权弹窗'}
                  </button>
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

          {step === 'form' && (
            <div className="wizard-form">
              <button className="back-link" onClick={() => setStep('auth')}>
                <ArrowLeft size={14} /> 更换授权方式
              </button>

              <div className="segmented segmented--small wizard-mode">
                <button className={mode === 'create' ? 'active' : ''} onClick={() => setMode('create')}>
                  <Plus size={13} /> 新建仓库
                </button>
                <button className={mode === 'import' ? 'active' : ''} onClick={() => setMode('import')}>
                  <GitBranch size={13} /> 导入已有专用仓库
                </button>
              </div>

              {mode === 'create' ? (
                <>
                  <label className="field-label">分组名称</label>
                  <input
                    className="input"
                    value={groupName}
                    onChange={(event) => setGroupName(event.target.value)}
                    placeholder="例如：工作笔记"
                    autoFocus
                  />
                  <label className="field-label">仓库名称（可选）</label>
                  <input
                    className="input"
                    value={repoName}
                    onChange={(event) => setRepoName(event.target.value)}
                    placeholder="留空则根据分组名自动生成"
                  />
                  <label className="field-label">仓库描述（可选）</label>
                  <input
                    className="input"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="留空则自动生成"
                  />
                  <div className="wizard-note">
                    <Lock size={13} /> 仓库将创建为私有，并写入 MDVault 统一标记；同名分组与仓库名会被自动检测。
                  </div>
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
                </>
              )}

              <button
                className="btn btn--primary btn--block"
                onClick={() => void submit()}
                disabled={busy || (mode === 'create' ? !groupName.trim() : !importRepo.trim())}
              >
                {busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
                {busy ? '处理中…' : mode === 'create' ? '创建分组与私有仓库' : '校验标记并导入'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
