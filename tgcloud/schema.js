import { table, integer, text, index, sql } from 'sdk/db';

// Watch Satellite TV — IPTV Mini App on Telegram Serverless.
// Users are registered on /start and on first Mini App open (register
// endpoint). Channels are cached from iptv-org playlists (lazy refresh,
// see lib/catalog.js). No foreign keys (platform forbids them): the
// *_user_id / channel_id columns are logical links, enforced in app code.

export const users = table('users', {
  tgId: integer('tg_id').primaryKey(),
  username: text('username'),
  firstName: text('first_name'),
  languageCode: text('language_code'),
  // The user's chosen UI language (fa/en/zh/ar/ru). NULL = not chosen
  // yet — /start shows the language picker until they pick one.
  language: text('language'),
  createdAt: integer('created_at').default(sql`(unixepoch())`),
  lastSeenAt: integer('last_seen_at').default(sql`(unixepoch())`),
});

// One row per (feed, stream url). A channel id in a playlist is not
// globally unique, so the url is the identity; the feed keeps the same
// channel in two feeds separate.
export const channels = table('channels', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  feed: text('feed').notNull(),
  // Which playlist a row came from ('fas', 'persiana', or the feed key
  // for single-source feeds). The fas feed merges two playlists, so
  // the source decides which probe filter applied at insert time.
  source: text('source'),
  tvgId: text('tvg_id'),
  name: text('name').notNull(),
  logo: text('logo'),
  groupName: text('group_title'),
  url: text('url').notNull(),
  // 'https' = directly playable in the Mini App; 'http' = mixed-content
  // blocked, hidden by default until a proxy exists.
  tier: text('tier').notNull().default('https'),
  reports: integer('reports').notNull().default(0),
  // Auto-hide (2026-11-30): 1 = the channel failed consistently
  // (>= 5 failed votes, 0 played, last 7 days — see the
  // playbackFeedback endpoint) and is excluded from the feed lists
  // and search. A 'played' vote un-hides it. Favorites are NOT
  // filtered, so an explicit favorite stays visible. refreshFeed
  // never touches this flag (upserts only the content columns).
  hidden: integer('hidden').notNull().default(0),
  checkedAt: integer('checked_at').default(sql`(unixepoch())`),
}, (t) => ({
  feedUrlIdx: index('idx_channels_feed_url').on(t.feed, t.url),
  feedIdx: index('idx_channels_feed').on(t.feed),
  hiddenIdx: index('idx_channels_hidden').on(t.hidden),
}));

// When a feed was last refreshed from iptv-org (key = feed name).
export const cacheMeta = table('cache_meta', {
  key: text('key').primaryKey(),
  value: text('value'),
  updatedAt: integer('updated_at').default(sql`(unixepoch())`),
});

export const favorites = table('favorites', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  channelId: integer('channel_id').notNull(),
  createdAt: integer('created_at').default(sql`(unixepoch())`),
}, (t) => ({
  userChannelIdx: index('idx_favorites_user_channel').on(t.userId, t.channelId),
  userIdx: index('idx_favorites_user').on(t.userId),
}));

export const reports = table('reports', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  channelId: integer('channel_id').notNull(),
  reason: text('reason'),
  createdAt: integer('created_at').default(sql`(unixepoch())`),
}, (t) => ({
  channelIdx: index('idx_reports_channel').on(t.channelId),
}));

// Silent playback feedback, one vote per user per channel per day
// (the endpoint upserts on (user, channel, day) so a retry or a
// second play of the same channel doesn't spam the table).
// outcome: 'played' = the video actually started (onplaying fired),
// 'failed' = a fatal play error. (A third outcome, 'vpn', was
// removed 2026-11-28: Telegram is filtered in Iran, so every user
// is already on a VPN and the distinction is meaningless.)
export const playbackFeedback = table('playback_feedback', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  channelId: integer('channel_id').notNull(),
  outcome: text('outcome').notNull(),
  // Unix day (floor(now/86400)): the dedup window for one vote.
  day: integer('day').notNull(),
  createdAt: integer('created_at').default(sql`(unixepoch())`),
}, (t) => ({
  userChannelDayIdx: index('idx_feedback_user_channel_day').on(t.userId, t.channelId, t.day),
  channelIdx: index('idx_feedback_channel').on(t.channelId),
  // Range scans on created_at (7-day stats) must not full-scan the
  // table — the rows_read limit kills them. Covers GROUP BY outcome too.
  createdAtOutcomeIdx: index('idx_feedback_created_outcome').on(t.createdAt, t.outcome),
}));

// Daily rollup of playback feedback (one row per day). The raw table
// grows ~30k rows/day, so aggregating it per stats view hits the
// rows_read limit no matter the index — the 7-day stats read this
// tiny table instead (<= 7 rows). Maintained by the playbackFeedback
// endpoint; backfilled once from the raw rows.
export const feedbackDaily = table('feedback_daily', {
  day: integer('day').primaryKey(),
  played: integer('played').notNull().default(0),
  failed: integer('failed').notNull().default(0),
});

// Tiny key/value store for the admin's multi-step flows (e.g. the
// broadcast draft). Serverless handlers have no memory between calls,
// so the flow state lives here, not in a variable.
export const adminState = table('admin_state', {
  key: text('key').primaryKey(),
  value: text('value'),
  updatedAt: integer('updated_at').default(sql`(unixepoch())`),
});

// Support inbox (same design as FontStory): a user taps the
// reply-keyboard «پیام به پشتیبانی» button, writes one message, it is
// sent to the owner; the owner answers by replying to that message in
// the bot chat. support_pending tracks who is mid-message;
// support_map links the owner's copy of a support message back to
// the user who sent it.
export const supportPending = table('support_pending', {
  tgId: integer('tg_id').primaryKey(),
  createdAt: integer('created_at').default(sql`(unixepoch())`),
});

export const supportMap = table('support_map', {
  ownerMsgId: integer('owner_msg_id').primaryKey(),
  userId: integer('user_id').notNull(),
  createdAt: integer('created_at').default(sql`(unixepoch())`),
});
