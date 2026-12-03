// 테스트용 가짜 GitHub: 저장소 하나(o/r), 알림 스레드의 읽음 상태(unread·last_read_at)까지 흉내 낸다.
'use strict';

const { AppModel } = require('../../src/app-model');
const { createL10n } = require('../../src/l10n');
const { GitHubError } = require('../../src/core/github-api');

const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

function clockAt(start) {
  let ms = Date.parse(start);
  return { now: () => new Date(ms).toISOString(), advance: (minutes) => { ms += minutes * 60000; } };
}

/** 저장소 하나(o/r), PR 두 개(#5 내 PR, #6), 댓글이 달리면 그 PR의 알림 스레드가 안 읽음이 되는 GitHub. */
function fakeGitHub(clock) {
  const pull = (number, login) => ({
    number, title: `PR ${number}`, html_url: `https://github.com/o/r/pull/${number}`, user: { login }, head: { ref: `b${number}` },
    created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-20T00:00:00Z', merged_at: null, closed_at: null, merge_commit_sha: null,
  });
  const gh = {
    /** GitHub 서버 시계가 이 PC보다 빠른 정도(ms). */
    skewMs: 0,
    /** 토큰 → 계정. 없는 토큰은 401. */
    accounts: { t: 'me' },
    /** GitBell이 찾는(저장한) 토큰. */
    token: 't',
    gate: null,
    patches: [],
    pulls: [pull(5, 'me'), pull(6, 'amy')],
    comments: [],
    /** PR 번호 → 리뷰(REST 모양). */
    reviews: {},
    threads: {},
    comment(number, login, body = null) {
      const at = clock.now();
      const id = 1000 + gh.comments.length;
      gh.comments.push({ id, issue_url: `https://api.github.com/repos/o/r/issues/${number}`, html_url: `https://github.com/o/r/pull/${number}#c${id}`,
        user: { login }, body: body || `comment ${id}`, created_at: at });
      const thread = gh.threads[number] || { id: String(9000 + number), last_read_at: null, repository: { full_name: 'o/r' },
        subject: { type: 'PullRequest', url: `https://api.github.com/repos/o/r/pulls/${number}` } };
      Object.assign(thread, { unread: true, updated_at: at });
      gh.threads[number] = thread;
      gh.pulls.find((item) => item.number === number).updated_at = at;
    },
    async get(path, token = 't') {
      if (gh.gate) await gh.gate;
      if (!(token in gh.accounts)) throw new GitHubError('unauthorized', '', 401);
      if (path === 'user') return { login: gh.accounts[token] };
      const copy = (value) => JSON.parse(JSON.stringify(value));
      if (path.startsWith('user/repos')) return [{ full_name: 'o/r', pushed_at: clock.now(), archived: false }];
      if (path.startsWith('notifications')) return copy(Object.values(gh.threads));
      if (path.startsWith('repos/o/r/pulls/comments')) return [];
      if (path.startsWith('repos/o/r/pulls?')) return copy(gh.pulls);
      if (/repos\/o\/r\/pulls\/\d+\/reviews/.test(path)) return copy(gh.reviews[path.split('/')[4]] || []);
      if (path.startsWith('repos/o/r/issues/comments')) {
        const since = Date.parse(new URL(path, 'https://x/').searchParams.get('since') || 0);
        return copy(gh.comments.filter((item) => Date.parse(item.created_at) >= since));
      }
      if (path.startsWith('repos/o/r/activity')) return [];
      throw new GitHubError('http', path, 404);
    },
    async patch(path) {
      if (gh.patchGate) await gh.patchGate;
      const id = path.split('/').pop();
      gh.patches.push(id);
      const thread = Object.values(gh.threads).find((item) => item.id === id);
      if (thread) Object.assign(thread, { unread: false, last_read_at: iso(Date.parse(clock.now()) + gh.skewMs) });
    },
  };
  return gh;
}

function makeModel(gh, clock, settings = null, { store = {}, notifier = {} } = {}) {
  return new AppModel({
    store: { loadState: () => null, saveState() {}, loadSettings: () => settings, saveSettings() {}, ...store },
    tokens: {
      resolve: async () => (gh.token ? { value: gh.token, source: 'saved' } : null),
      save: (value) => { gh.token = value; return true; },
      remove() { gh.token = null; },
    },
    createAPI: (token) => ({ get: (path) => gh.get(path, token), patch: (path) => gh.patch(path) }),
    notifier: { post() {}, postTest() {}, postUpdate() {}, dismiss() {}, ...notifier },
    system: { openURL() {}, copyText() {}, getLaunchAtLogin: () => false, setLaunchAtLogin() {} },
    l10n: createL10n({ korean: false }),
    version: '0.6.1',
    now: clock.now,
    undoMs: 50,
  });
}

/** 첫 확인(조용히 채움) 뒤에 댓글을 달고 다시 확인해, 안 읽은 항목이 있는 상태를 만든다. */
async function withUnread(comments, settings) {
  const clock = clockAt('2026-11-26T09:00:00Z');
  const gh = fakeGitHub(clock);
  const model = makeModel(gh, clock, settings);
  await model.refresh();
  clock.advance(5);
  for (const [number, login] of comments) { gh.comment(number, login); clock.advance(1); }
  await model.refresh();
  return { clock, gh, model };
}

module.exports = { clockAt, fakeGitHub, makeModel, withUnread };
