/**
 * Feed-facing re-exports of shared keyset helpers (keeps feed imports stable).
 */
export {
  encodeKeysetCursor as encodeFeedCursor,
  decodeKeysetCursor as decodeFeedCursor,
  parseLimit as parseFeedLimit,
  appendKeysetDesc,
  pageResult,
  type KeysetCursor,
} from "../../shared/http/keysetCursor.js";
