// Matching against stored reference fingerprints. Hash lookups run in PostgreSQL; the vote is computed here.
import { bestMatch } from './fingerprint.js';

/** Returns { refId, holderId, votes } for the best reference, or null. */
export async function findBestReference(query, q) {
  if (!query.hashes.length) return null;
  const hashes = [...new Set(query.hashes)];
  const rows = await q(
    `select rh.reference_id as "refId", rh.hash, rh.t, rf.holder_id as "holderId"
       from playgo_private.reference_hashes rh
       join playgo_private.reference_fingerprints rf on rf.id = rh.reference_id
      where rh.hash = any($1::bigint[])`,
    [hashes]
  );
  const holderOf = new Map(rows.map((r) => [r.refId, r.holderId]));
  const best = bestMatch(query, rows.map((r) => ({ refId: r.refId, hash: r.hash, t: r.t })));
  return best ? { refId: best.refId, holderId: holderOf.get(best.refId), votes: best.votes } : null;
}
