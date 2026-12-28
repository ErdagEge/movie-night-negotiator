# 🎬 Movie Night Negotiator

Pick a movie together. Create a lobby, everyone adds titles and ranks them, and the app computes a fair winner (Borda). It’s multiplayer, live, and free-tier friendly. Optional AI provides a short “why this fits everyone” rationale when you finalize.

> Demo: https://movie-night-negotiator.vercel.app/

---

## Why it’s nice

- **Instant collaboration:** See new titles, members, and ranking progress live.
- **Fair outcome:** Uses **Borda count** so everyone’s preferences count, not just the loudest voice.
- **Frictionless joining:** Share a **short invite link**; guests pick a nickname and jump in.
- **One-click finale:** Host computes the winner; (optional) AI explains why it suits the group.
- **Zero-cost stack:** Next.js on Vercel + Supabase (DB, Realtime). Optional paid AI explanations.

---

## Key features

- 🧑‍🤝‍🧑 **Multi-user lobbies** with presence (who’s online)
- 📝 **Add titles** quickly; live updates for all participants
- 🗳️ **Ranked voting (Borda)** with score breakdown
- ✅ **Finalize gate**: shows “full ballots” count and enables finalize at the right time
- 🔗 **Short invites**: `/j/<code>` redirects to the lobby
- 🧠 **AI rationale** (optional): cached for the current result
- 🌗 **Clean, minimal UI** with dark-mode friendly colors

---

## How it works

1. **Create** a lobby → share the short link.
2. **Add** movie candidates (anyone).
3. **Rank** your list locally; save when ready.
4. **Watch progress**: “Full ballots: X / Y · Candidates: Z.”
5. **Finalize** (host): computes winner and shows scores.
6. *(Optional)* **Generate AI rationale**: a short, friendly justification.

---

## Tech stack

- **Frontend:** Next.js (App Router), TypeScript, Tailwind
- **Realtime:** Supabase Channels (Postgres Changes + Presence)
- **Data:** Supabase Postgres (lobbies, members, candidates, rankings, results)
- **Auth model:** Supabase anonymous sessions verified on the server. Lobby creators are hosts.
- **AI (optional):** OpenAI for a single, cached rationale per lobby

---

## Privacy & cost

- Guests use an anonymous Supabase account and an optional nickname. Clearing site data can lose access to that account.
- Runs comfortably on **free tiers** (Vercel + Supabase). AI is **opt-in** and cached until the host finalizes again.

---

## Development

Use Node.js 24 and run `npm ci`. Configure a dedicated Supabase project with anonymous sign-in enabled and apply the three files in [supabase/migrations](supabase/migrations) in filename order. Read the [rollout notes](IMPROVEMENT_PLAN.md) first for an existing database.

Set these variables in `.env.local` and in the matching deployment environment.

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` identify the project and publishable client key.
- `SUPABASE_SERVICE_ROLE_KEY` is a private server credential for the same project. Never expose it to browsers or commit it.
- `OPENAI_API_KEY` is optional. Leave it unset for free voting without paid AI calls.

Vercel preview builds use the isolated `mnn_staging` schema and disable paid AI requests. See [preview setup](IMPROVEMENT_PLAN.md#isolated-staging) before deploying a preview.

Run `npm run dev`. Run `npm test`, `npm run lint`, `npm run build` and `npm audit` for local checks. The database tests run in embedded Postgres with synthetic roles.

For the browser suite, run `npx playwright install chromium` and `TEST_APP_URL=http://localhost:3000 npm run e2e` against a running disposable instance. The suite creates two anonymous accounts, a lobby, candidates and rankings. It does not call a paid AI model.

Only complete member ballots count. The host can finalize as soon as one is ready. Lobby URLs and short codes are invitations. Members can see individual rankings and nicknames in the published result.

---

## License

MIT
