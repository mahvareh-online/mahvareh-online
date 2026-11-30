import { db, EndpointError } from 'sdk';
import { sql, eq, and } from 'sdk/db';
import { playbackFeedback, feedbackDaily, channels } from '../schema.js';
import { ensureUser } from '../lib/users.js';

// Silent playback feedback from the Mini App — the app itself knows
// whether a channel played, so nobody has to be asked.
// Input: { channel_id: number, outcome: 'played' | 'failed' }.
// 'played' = onplaying fired (the video actually started),
// 'failed' = a fatal play error. One vote per user per channel per
// day: a repeat call the same day updates the row instead of adding
// one, so retries and channel-hopping can't spam the table.
// (There used to be a third outcome, 'vpn', with a «با VPN کار کرد»
// button — removed 2026-11-28: Telegram itself is filtered in Iran,
// so every user here is already on a VPN and the distinction is
// meaningless.)
const OUTCOMES = new Set(['played', 'failed']);

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user?.id) {
    throw new EndpointError('No Telegram user in init data', { code: 'NO_USER' });
  }
  await ensureUser(user);
  const channelId = Number(input?.channel_id);
  const outcome = String(input?.outcome || '');
  if (!Number.isInteger(channelId) || channelId <= 0) {
    throw new EndpointError('channel_id is required', { code: 'BAD_INPUT' });
  }
  if (!OUTCOMES.has(outcome)) {
    throw new EndpointError('outcome must be played or failed', { code: 'BAD_INPUT' });
  }
  const now = Math.floor(Date.now() / 1000);
  const day = Math.floor(now / 86400);
  const existing = await db
    .select()
    .from(playbackFeedback)
    .where(
      and(
        eq(playbackFeedback.userId, user.id),
        eq(playbackFeedback.channelId, channelId),
        eq(playbackFeedback.day, day),
      ),
    )
    .get();
  if (existing) {
    await db
      .update(playbackFeedback)
      .set({ outcome, createdAt: now })
      .where(eq(playbackFeedback.id, existing.id))
      .run();
    // Vote flipped outcome the same day: move one count between buckets.
    if (existing.outcome !== outcome) {
      await bumpRollup(day, existing.outcome, -1);
      await bumpRollup(day, outcome, 1);
    }
  } else {
    await db
      .insert(playbackFeedback)
      .values({ userId: user.id, channelId, outcome, day, createdAt: now })
      .run();
    await bumpRollup(day, outcome, 1);
  }
  // Auto-hide check (never allowed to break the vote recording).
  await maybeAutoHide(channelId, outcome, day);
  return { ok: true };
}

// Auto-hide consistently failing channels: if the channel's last-7-days
// votes are >= 5 failed and 0 played, it is dead — hide it from the
// feed lists and search (favorites are not filtered). A 'played' vote
// on a hidden channel un-hides it, so a fixed stream comes back.
// Since 2026-11-30 the rule also hides near-dead channels: >= 20
// failed votes with a played rate under 5% (e.g. شبکه 3 at 1/273,
// Persiana Sports 1 at 8/257) — the strict zero-played rule could
// never hide those, and one stray 'played' vote kept them visible
// forever. Flaky-but-alive channels (e.g. MBC Persia 199 played /
// 23 failed, ~90% played) are far above the 5% line and stay visible.
// The per-channel count uses idx_feedback_channel, so it stays small
// no matter how big the table gets.
async function maybeAutoHide(channelId, outcome, day) {
  try {
    if (outcome === 'played') {
      await db
        .update(channels)
        .set({ hidden: 0 })
        .where(and(eq(channels.id, channelId), eq(channels.hidden, 1)))
        .run();
      return;
    }
    const weekDay = day - 7;
    const rows = await db.all(
      sql`SELECT outcome, count(*) AS n FROM playback_feedback WHERE channel_id = ${channelId} AND day >= ${weekDay} GROUP BY outcome`,
    );
    let played = 0;
    let failed = 0;
    for (const r of rows || []) {
      if (r.outcome === 'played') played = r.n;
      else if (r.outcome === 'failed') failed = r.n;
    }
    const total = played + failed;
    if (
      (failed >= 5 && played === 0) ||
      (failed >= 20 && total > 0 && played / total < 0.05)
    ) {
      await db
        .update(channels)
        .set({ hidden: 1 })
        .where(and(eq(channels.id, channelId), eq(channels.hidden, 0)))
        .run();
    }
  } catch (e) {
    console.error('auto-hide check failed', e);
  }
}

// Keep the daily rollup (feedback_daily) in sync: the 7-day stats read
// it instead of aggregating the raw table (~30k rows/day — any scan
// over it hits the rows_read limit). Upsert with the delta baked into
// the insert values so the first vote of a day is counted too.
async function bumpRollup(day, outcome, delta) {
  const isPlayed = outcome === 'played';
  await db
    .insert(feedbackDaily)
    .values({ day, played: isPlayed ? delta : 0, failed: isPlayed ? 0 : delta })
    .onConflictDoUpdate({
      target: feedbackDaily.day,
      set: isPlayed
        ? { played: sql`max(${feedbackDaily.played} + ${delta}, 0)` }
        : { failed: sql`max(${feedbackDaily.failed} + ${delta}, 0)` },
    })
    .run();
}
