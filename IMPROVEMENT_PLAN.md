# Movie Night Negotiator improvement plan

## 1. Protect voting correctness and make changes testable

Implemented on this branch.

- Use the same ballot rules for progress and finalization. A member must rank every current candidate once with consecutive positions starting at one. As before, the host may finalize when one complete ballot exists. Partial ballots contribute no points.
- Preserve the production Borda convention. With N movies, award N points for first down to one point for last. Break ties by most first places, then second places and so on, then ascending candidate ID.
- Replace a member’s ranking in one database transaction. Invalid input and insert failures preserve the previous ranking.
- Save the titles, voter rankings, nicknames and breakdown with each result. A new finalization replaces the previous snapshot and clears its cached explanation. Older results retain their winner and scores but have no historical breakdown.
- Keep edits through candidate refreshes, show the lobby title and save status, and label keyboard controls.
- Upgrade Next.js, React, Tailwind and ESLint configuration. Test ballots and SQL rollback locally with Node and embedded Postgres.

## 2. Access, concurrency and maintainability

- Verify Supabase anonymous users in the API. Only the server uses the service key. Member checks protect reads and candidate additions. Creator checks protect finalization, deletion, code rotation and AI generation. Short links and full lobby URLs still let new users join.
- Apply row-level security to all five voting tables. Realtime clients can read member, candidate and result rows for their own groups. Raw rankings and privileged functions remain server-only.
- Read one database snapshot, including every ranking and the result revision. Lock the lobby and compare snapshots when publishing. If a vote changed, return HTTP 409 and let the host retry.
- Separate ranking, presence, shared controls and result rendering. Coalesce progress updates, refresh after reconnect and retain local drafts. The Playwright suite uses two isolated browser sessions. PR #3 overlaps these changes and needs reconciliation before any separate merge.

## 3. Verification and rollout

### Isolated staging

The free hosted SQL check uses separate `mnn_staging` and `mnn_staging_private` schemas. [The renderer](scripts/staging.mjs) rewrites schema names and omits publication changes. Its output is for new staging schemas only. The project records this separately as `movie_night_pr_six_isolated_staging`. Inspect remote migration history before syncing with CLI tools.

Run [the staging check](scripts/check-staging.sql) in a single transaction. It rolls back synthetic rows and the temporary authenticated schema grant. Checks cover invalid ballots, nonmembers, stale publication, duplicate publication, 1,024 rankings, cross-lobby visibility, write restrictions and operator-only host transfer. For a hosted preview, run [the preview grants](scripts/enable-preview.sql) and expose only `mnn_staging` in the Data API alongside the existing schemas. Leave `mnn_staging_private` unexposed. The preview grants allow authenticated membership-scoped reads and add three staging tables to Realtime. Vercel preview builds use this schema. Local and production builds use `public`. Keep the preview secret scoped to the reviewed branch and revoke it when the review ends.

### Release gates

1. Configure anonymous sign-in, the client URL and key, and the matching server-only key. Keep AI disabled for a free deployment. Verify that only trusted preview code has access to the private key.
2. On a disposable app database, apply the base, voting and access migrations in order. Verify the browser suite, online presence and realtime updates with polling disabled or before the seven-second fallback. Verify the API rejects an invalid session.
3. Before any live cutover, back up data, roles, grants and policies. Pause writes and coordinate the three migrations with deployment. The access migration revokes the old app's anonymous access. Reverting just the app after this point will leave it unable to write. Use the coordinated backup for rollback if needed.
4. Existing unsigned IDs are not proof of identity. For a legacy lobby, independently verify its owner and have the new authenticated account join without voting. A database operator can then run `select movie_private.transfer_host(room_uuid, previous_host_uuid, new_host_uuid)` using verified IDs in a transaction. Confirm the new owner and ballot before committing. Do not bulk-claim lobbies by nickname or cookie. Historical snapshots remain unchanged.
5. Confirm host and guest behavior after deployment. Recheck permissions and migration history. Keep any unrelated tables outside this application's access policies.
