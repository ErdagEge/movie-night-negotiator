# Movie Night Negotiator improvement plan

## 1. Protect voting correctness and make changes testable

Implemented on this branch.

- Use the same ballot rules for progress and finalization. A member must rank every current candidate once with consecutive positions starting at one. As before, the host may finalize when one complete ballot exists. Partial ballots contribute no points.
- Preserve the production Borda convention. With N movies, award N points for first down to one point for last. Break ties by most first places, then second places and so on, then ascending candidate ID.
- Replace a member’s ranking in one database transaction. Invalid input and insert failures preserve the previous ranking.
- Save the titles, voter rankings, nicknames and breakdown with each result. A new finalization replaces the previous snapshot and clears its cached explanation. Older results retain their winner and scores but have no historical breakdown.
- Keep edits through candidate refreshes, show the lobby title and save status, and label keyboard controls.
- Upgrade Next.js, React, Tailwind and ESLint configuration. Test ballots and SQL rollback locally with Node and embedded Postgres.

## 2. Verify before deploying

1. Use a staging copy of the existing Supabase schema. The original repository contains no base schema or policies. Apply [the additive migration](supabase/migrations/202612280001_voting.sql) **before** deploying this code. It adds two nullable result columns and an invoker-rights function. Confirm the API role can lock a membership row and replace its ballot under the actual policies. Reload the PostgREST schema cache if needed.
2. Run the checks in the README. In two separate browser profiles, create a lobby, join by short link, add two films, save opposing rankings, and verify equal scores. Add another film and verify both ballots need resaving. Save one and finalize. Change the order and refresh in the second profile. The published breakdown should stay unchanged until the host finalizes again.
3. Check that the host can generate a cached explanation with a staging key and guests cannot initiate generation. Verify voting works without a key.
4. Roll back the app first if needed. The old app ignores the extra columns. Re-finalize after returning to this version if the old app wrote results during rollback.

## 3. Next changes by priority

| Priority | Work | Acceptance check |
| --- | --- | --- |
| P0 before use beyond trusted groups | Replace the unsigned guest ID cookie with Supabase anonymous auth, migrate host ownership and enforce membership and ownership in database policies. The current API role and client-supplied identity alone cannot establish who owns a ballot. Review execute grants on the new RPC and read access to saved voter details. | Two authenticated guests cannot change each other’s ballots, perform host actions or read another lobby through direct database requests. |
| P1 | Version the base schema and policies. Read members, movies and votes in one consistent database snapshot during finalization and handle PostgREST row limits. | A clean Supabase instance can run the app. A concurrent edit or a lobby above the row limit cannot publish a partial tally. |
| P1 | Add browser tests for realtime reconnects and simultaneous edits. Coalesce repeated progress requests. | Two sessions recover from a dropped connection without losing a draft or duplicating listeners. |
| P2 | Split the remaining lobby component into presence, ranking and results modules. Coordinate with open PR #3 before merging overlapping changes. | Existing scoring and database tests still pass and the two-profile flow remains unchanged. |
