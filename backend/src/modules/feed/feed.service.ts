/**
 * Feed domain helpers (Phase 1 service extraction).
 * Routes stay thin adapters; cursor + engagement writes live here / sibling modules.
 */
export {
  encodeFeedCursor,
  decodeFeedCursor,
  parseFeedLimit,
} from "./feed.cursor.js";

export {
  bumpCommentCount,
  recordPostView,
  togglePostLike,
} from "./engagementWrites.js";
