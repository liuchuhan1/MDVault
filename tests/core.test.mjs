import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESCRIPTION_PREFIX,
  MARKER_APP,
  MARKER_FILE,
  MARKER_SCHEMA,
  buildDescription,
  classifyHttpError,
  createMarker,
  isDuplicateName,
  isMarkedDescription,
  makeCloneUrl,
  normalizeGroupName,
  parseMarker,
  stripCredentials,
  toRepoName,
  uniqueGroupName,
  validateMarker,
} from '../electron/integration/core.ts';

test('createMarker 生成带统一标记的完整结构', () => {
  const marker = createMarker({
    groupId: 'g1',
    groupName: '工作',
    repoFullName: 'alice/notes',
    provider: 'github',
  });
  assert.equal(marker.app, MARKER_APP);
  assert.equal(marker.schema, MARKER_SCHEMA);
  assert.equal(marker.groupId, 'g1');
  assert.equal(marker.provider, 'github');
  assert.ok(marker.createdAt);
});

test('parseMarker 对非法文本返回 null', () => {
  assert.equal(parseMarker('not json'), null);
  assert.equal(parseMarker('[]'), null);
  assert.equal(parseMarker('null'), null);
  assert.deepEqual(parseMarker('{"app":"MDVault"}'), { app: 'MDVault' });
});

test('validateMarker 正确区分本软件标记与外来/损坏/版本不符标记', () => {
  const valid = createMarker({ groupId: 'g1', groupName: '工作', repoFullName: 'a/b', provider: 'github' });
  assert.deepEqual(validateMarker(valid), { kind: 'valid', groupId: 'g1' });
  assert.equal(validateMarker(null).kind, 'corrupt');
  assert.equal(validateMarker({ ...valid, app: 'OtherApp' }).kind, 'foreign');
  assert.equal(validateMarker({ ...valid, schema: 99 }).kind, 'version');
  assert.equal(validateMarker({ app: 'MDVault', schema: 1 }).kind, 'corrupt');
  assert.equal(validateMarker({ ...valid, groupId: '' }).kind, 'corrupt');
});

test('描述标记与常量', () => {
  assert.equal(MARKER_FILE, '.mdvault.json');
  const desc = buildDescription('我的笔记', '工作');
  assert.ok(desc.startsWith(DESCRIPTION_PREFIX));
  assert.ok(desc.includes('我的笔记'));
  assert.ok(isMarkedDescription(desc));
  assert.ok(!isMarkedDescription('普通仓库'));
  assert.ok(buildDescription(undefined, '工作').includes('工作'));
});

test('分组名称规范化与仓库名转换', () => {
  assert.equal(normalizeGroupName('  工作  笔记  '), '工作 笔记');
  assert.equal(normalizeGroupName('   '), null);
  assert.equal(normalizeGroupName('a/b'), null);
  assert.equal(normalizeGroupName('x'.repeat(51)), null);
  assert.equal(toRepoName('工作笔记 Work'), 'work');
  assert.equal(toRepoName('a/b:c'), null);
  assert.equal(toRepoName('...'), 'mdvault-notes');
});

test('重复分组检测与自动命名', () => {
  const groups = [{ id: '1', name: '工作' }, { id: '2', name: '读书' }];
  assert.equal(isDuplicateName(groups, '工作'), true);
  assert.equal(isDuplicateName(groups, '工作 ', true), true);
  assert.equal(isDuplicateName(groups, '工作', '1'), false);
  assert.equal(uniqueGroupName(groups, '工作'), '工作 (2)');
  assert.equal(uniqueGroupName(groups, '生活'), '生活');
});

test('HTTP 错误分类覆盖权限/重复/限流/网络', () => {
  assert.equal(classifyHttpError(401).code, 'AUTH_REQUIRED');
  assert.equal(classifyHttpError(403).code, 'PERMISSION_DENIED');
  assert.equal(classifyHttpError(404).code, 'NOT_FOUND');
  assert.equal(classifyHttpError(429).code, 'RATE_LIMITED');
  assert.equal(classifyHttpError(500).code, 'NETWORK');
  assert.equal(classifyHttpError(422, '{"message":"Repository already exists"}').code, 'CONFLICT');
  assert.equal(classifyHttpError(422, '{"message":"invalid"}').code, 'CONFLICT');
  assert.ok(classifyHttpError(403).message.includes('权限不足'));
});

test('凭据 URL 构造与脱敏', () => {
  const url = makeCloneUrl('github', 'alice/notes', 'tok@en');
  assert.ok(url.includes('github.com/alice/notes.git'));
  assert.ok(url.includes('tok%40en'));
  assert.equal(stripCredentials(url), 'https://github.com/alice/notes.git');
  assert.ok(makeCloneUrl('gitlab', 'a/b', 't').includes('oauth2:'));
  assert.throws(() => makeCloneUrl('unknown', 'a/b', 't'), /不支持的平台/);
});
