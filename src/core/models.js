// 활동 종류와 항목 모양.
// 시각은 모두 ISO 8601 문자열(UTC)로 둔다. 상태 파일에 그대로 저장하고 비교할 때만 Date.parse로 바꾼다.
'use strict';

const EventKind = Object.freeze({
  prOpened: 'prOpened',
  prMerged: 'prMerged',
  prClosed: 'prClosed',
  /** 내게 리뷰를 요청했다(PR 목록의 requested_reviewers, 팀 요청은 알림함의 reason으로 안다). */
  reviewRequested: 'reviewRequested',
  reviewApproved: 'reviewApproved',
  reviewChangesRequested: 'reviewChangesRequested',
  reviewCommented: 'reviewCommented',
  comment: 'comment',
  push: 'push',
  forcePush: 'forcePush',
  branchCreated: 'branchCreated',
});

/** 화면 위쪽 필터에 쓰는 묶음. */
const EventCategory = Object.freeze({ pullRequests: 'pullRequests', reviews: 'reviews', commits: 'commits' });

/** 알림을 켜고 끄는 단위. */
const NotificationGroup = Object.freeze({
  newPullRequests: 'newPullRequests',
  merges: 'merges',
  reviews: 'reviews',
  comments: 'comments',
  commits: 'commits',
});

function categoryOf(kind) {
  switch (kind) {
    case EventKind.prOpened:
    case EventKind.prMerged:
    case EventKind.prClosed:
      return EventCategory.pullRequests;
    case EventKind.reviewRequested:
    case EventKind.reviewApproved:
    case EventKind.reviewChangesRequested:
    case EventKind.reviewCommented:
    case EventKind.comment:
      return EventCategory.reviews;
    default:
      return EventCategory.commits;
  }
}

function isPush(kind) {
  return categoryOf(kind) === EventCategory.commits;
}

function notificationGroupOf(kind) {
  switch (kind) {
    case EventKind.prOpened: return NotificationGroup.newPullRequests;
    case EventKind.prMerged:
    case EventKind.prClosed: return NotificationGroup.merges;
    case EventKind.reviewRequested:
    case EventKind.reviewApproved:
    case EventKind.reviewChangesRequested:
    case EventKind.reviewCommented: return NotificationGroup.reviews;
    case EventKind.comment: return NotificationGroup.comments;
    default: return NotificationGroup.commits;
  }
}

/** 활동 하나. id는 "owner/repo#종류:번호" 꼴이라 저장소끼리 겹치지 않는다. */
function makeEvent(fields) {
  return {
    actorAvatarURL: null,
    number: null,
    branch: null,
    isIssue: false,
    commitCount: null,
    before: null,
    after: null,
    detailResolved: true,
    isUnread: false,
    prAuthor: null,
    /** 본문에서 나를 @로 불렀는지. */
    mentionsMe: false,
    ...fields,
  };
}

function repoName(repo) {
  const parts = repo.split('/');
  return parts[parts.length - 1] || repo;
}

function time(value) {
  return value ? Date.parse(value) : NaN;
}

/** 'owner/repo'처럼 슬래시로 나뉜 경로를 주소에 붙일 수 있게 낱낱이 인코딩한다. */
function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

/** 같은 계정인지. GitHub 로그인 이름은 대소문자를 가리지 않는다. */
function sameLogin(a, b) {
  return typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
}

module.exports = {
  EventKind,
  sameLogin,
  NotificationGroup,
  categoryOf,
  isPush,
  notificationGroupOf,
  makeEvent,
  repoName,
  time,
  encodePath,
};
