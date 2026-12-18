/** List APIs: hide other users' sample rows; show your own. */

export function appendSampleVisibility(
  clauses: string[],
  params: unknown[],
  ownerColumn: string,
  viewerId?: string | null,
  sampleColumn = "is_sample",
) {
  if (viewerId) {
    params.push(viewerId);
    clauses.push(
      `(COALESCE(${sampleColumn}, false) = false OR ${ownerColumn} = $${params.length})`,
    );
    return;
  }
  clauses.push(`COALESCE(${sampleColumn}, false) = false`);
}

/** Shared feed cache must never include sample rows. */
export function appendPublicOnlySampleFilter(
  clauses: string[],
  sampleColumn = "is_sample",
) {
  clauses.push(`COALESCE(${sampleColumn}, false) = false`);
}
