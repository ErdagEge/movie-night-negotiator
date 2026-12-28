'use client';

import { useEffect, useRef, useState } from 'react';
import { reconcileOrder } from '@/lib/vote/borda';
import { lobbySchema } from '@/lib/supabase/schema';
import { useParams } from 'next/navigation';
import { Card, Button, Input } from './ui';
import { Ranking } from './Ranking';
import { FinalizeCard } from './FinalizeCard';
import { usePresence } from './usePresence';
import { ensureSession, createClient } from '@/lib/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';
type Candidate = { id: string; title: string; created_at: string; added_by: string | null };
type Member = { user_id: string; role: string; nickname: string | null; joined_at?: string };
type Progress = { candidateCount: number; memberCount: number; fullBallots: number; myIsFull: boolean; revision?: string };

/* ---------- helpers ---------- */
function getSavedName() {
  if (typeof window === 'undefined') return '';
  try { return localStorage.getItem('mn_name') || ''; } catch { return ''; }
}
function saveName(n: string) {
  try {
    localStorage.setItem('mn_name', n);
  } catch {}
}

export default function LobbyPage() {
  const { id } = useParams<{ id: string }>();
  return <Lobby key={id} lobbyId={id} />;
}

function Lobby({ lobbyId }: { lobbyId: string }) {
  const [title, setTitle] = useState('');

  // candidates + ranking
  const [cands, setCands] = useState<Candidate[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [draft, setOrder] = useState<string[]>([]);
  const order = reconcileOrder(draft, cands.map(c => c.id));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);

  // members + presence
  const [myName, setMyName] = useState(getSavedName());
  const [members, setMembers] = useState<Member[]>([]);
  const [userId, setUserId] = useState<string>('');
  const onlineIds = usePresence(lobbyId, userId);
  // broadcast fallback
  const broadcastChannelRef = useRef<RealtimeChannel | null>(null);

  // role + short link
  const [isHost, setIsHost] = useState(false);
  const [shortCode, setShortCode] = useState<string | null>(null);

  // progress
  const [progress, setProgress] = useState<Progress>({
    candidateCount: 0,
    memberCount: 0,
    fullBallots: 0,
    myIsFull: false,
  });

  // results: tick to trigger reloads for everyone when results change
  const [resultTick, setResultTick] = useState(0);

  // UX
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  /* ---------- data loaders ---------- */
  async function loadCandidates(): Promise<Candidate[]> {
    const res = await fetch(`/api/lobbies/${lobbyId}/candidates`, { cache: 'no-store' });
    const json = await res.json();
    if (!res.ok) {
      setErr(json.error ?? 'failed to load candidates');
      return [];
    }
    setCands(json.candidates);
    return json.candidates as Candidate[];
  }
  async function loadMyRanking() {
    const res = await fetch(`/api/lobbies/${lobbyId}/rankings`, { cache: 'no-store' });
    const json = await res.json();
    if (res.ok && Array.isArray(json.ranking)) {
      setSaved(json.ranking);
      setOrder(prev => prev.length ? prev : json.ranking);
    }
  }
  async function loadMembersOnce() {
    const res = await fetch(`/api/lobbies/${lobbyId}/members`, { cache: 'no-store' });
    const json = await res.json();
    if (res.ok) setMembers(json.members);
  }
  const progressRequest = useRef<Promise<void> | null>(null);
  const refreshPending = useRef(false);
  async function loadProgress() {
    if (progressRequest.current) {
      refreshPending.current = true;
      return progressRequest.current;
    }
    progressRequest.current = (async () => {
      do {
        refreshPending.current = false;
        await fetchProgress();
      } while (refreshPending.current);
    })().finally(() => { progressRequest.current = null; });
    return progressRequest.current;
  }
  async function fetchProgress() {
    const res = await fetch(`/api/lobbies/${lobbyId}/progress`, { cache: 'no-store' });
    const json = await res.json();
    if (res.ok) setProgress(json);
  }

  /* ---------- init: join + realtime ---------- */
  useEffect(() => {
    let mounted = true;

    const supabase = createClient();
    let membersChannel: RealtimeChannel | null = null;
    let candidatesChannel: RealtimeChannel | null = null;
    let resultsChannel: RealtimeChannel | null = null;
    let broadcastChannel: RealtimeChannel | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    (async () => {
      await ensureSession();
      if (!mounted) return;
      const joinRes = await fetch(`/api/lobbies/${lobbyId}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: myName || undefined }),
      });
      const joinJson = await joinRes.json();
      if (!mounted) return;
      if (!joinRes.ok) {
        setErr(joinJson.error ?? 'Could not join this lobby.');
        return;
      }
      setTitle(joinJson.title);
      if (typeof joinJson.code === 'string') setShortCode(joinJson.code);
      setIsHost(joinJson.role === 'host');
      await Promise.all([loadCandidates(), loadMyRanking(), loadMembersOnce(), loadProgress()]);

      if (!mounted) return;
      setUserId(joinJson.userId);

      membersChannel = supabase
        .channel(`lobby:${lobbyId}:members`)
        .on(
          'postgres_changes',
          { event: '*', schema: lobbySchema, table: 'lobby_members', filter: `lobby_id=eq.${lobbyId}` },
          async () => {
            if (!mounted) return;
            await loadMembersOnce();
            await loadProgress();
          }
        )
        .subscribe();

      // realtime: candidates
      function refreshMovies() {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          if (mounted) Promise.all([loadCandidates(), loadProgress()]).catch(() => {});
        }, 120);
      }
      candidatesChannel = supabase
        .channel(`lobby:${lobbyId}:candidates`)
        .on('postgres_changes',
          { event: '*', schema: lobbySchema, table: 'candidates', filter: `lobby_id=eq.${lobbyId}` },
          refreshMovies)
        .subscribe();

      // realtime: results — notify everyone to reload results
      resultsChannel = supabase
        .channel(`lobby:${lobbyId}:results`)
        .on(
          'postgres_changes',
          { event: '*', schema: lobbySchema, table: 'results', filter: `lobby_id=eq.${lobbyId}` },
          () => setResultTick(t => t + 1)
        )
        .subscribe();

      // broadcast fallback: instantly refresh candidates for all peers
      broadcastChannel = supabase
        .channel(`broadcast:lobby:${lobbyId}`, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: 'candidates_changed' }, refreshMovies)
        .on('broadcast', { event: 'ranking_changed' }, refreshMovies)
        .on('broadcast', { event: 'result_changed' }, () => setResultTick(t => t + 1))
        .subscribe();
      broadcastChannelRef.current = broadcastChannel;

      // fallback poll (gentle)
      pollTimer = setInterval(async () => {
        await Promise.all([loadMembersOnce(), loadProgress(), loadCandidates()]).catch(() => {});
      }, 7000);
    })().catch(() => {
      if (mounted) setErr('Could not connect to this lobby. Refresh to retry.');
    });

    return () => {
      mounted = false;
      clearTimeout(refreshTimer);
      if (membersChannel) supabase.removeChannel(membersChannel);
      if (candidatesChannel) supabase.removeChannel(candidatesChannel);
      if (resultsChannel) supabase.removeChannel(resultsChannel);
      if (broadcastChannel) supabase.removeChannel(broadcastChannel);
      if (pollTimer) clearInterval(pollTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyId]);

  // refresh on focus (multi-tab resilience)
  useEffect(() => {
    function onFocus() {
      if (userId) Promise.all([loadCandidates(), loadMembersOnce(), loadProgress()]).catch(() => {});
    }
    window.addEventListener('online', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('online', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyId, userId]);

  async function updateName() {
    try {
      const res = await fetch(`/api/lobbies/${lobbyId}/join`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: myName }),
      });
      if (!res.ok) throw new Error();
      saveName(myName);
      await loadMembersOnce();
    } catch { setErr('Could not update your name.'); }
  }

  /* ---------- actions ---------- */
  async function addCandidate() {
    setErr(null);
    if (!newTitle.trim()) {
      setErr('Enter a title');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/lobbies/${lobbyId}/candidates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? 'add failed');
        return;
      }
      setNewTitle('');
      await Promise.all([loadCandidates(), loadProgress()]);

      // broadcast to peers so host/guests refresh instantly
      try {
        await broadcastChannelRef.current?.send({
          type: 'broadcast',
          event: 'candidates_changed',
          payload: { lobbyId },
        });
      } catch {}
    } catch {
      setErr('Unable to confirm the new movie. Refresh before retrying.');
    } finally {
      setLoading(false);
    }
  }

  async function saveRanking() {
    setErr(null);
    if (!order.length) {
      setErr('No ranking to save');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/lobbies/${lobbyId}/rankings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ranking: order }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? 'save failed');
      else {
        setSaved(order);
        void broadcastChannelRef.current?.send({ type: 'broadcast', event: 'ranking_changed', payload: {} });
      }
      if (res.status === 409) await loadCandidates();
      await loadProgress();
    } catch {
      setErr('Could not confirm your save. Check your connection and retry.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteCandidate(cid: string) {
    if (!isHost) {
      setNote('Host only');
      return;
    }
    const ok = window.confirm('Delete this title for everyone?');
    if (!ok) return;

    const res = await fetch(`/api/lobbies/${lobbyId}/candidates/${cid}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr((json as { error?: string }).error ?? 'delete failed');
      return;
    }

    await Promise.all([loadCandidates(), loadProgress()]);

    // broadcast deletion
    try {
      await broadcastChannelRef.current?.send({
        type: 'broadcast',
        event: 'candidates_changed',
        payload: { lobbyId },
      });
    } catch {}
  }

  async function regenerateCode() {
    if (!isHost) {
      setNote('Host only');
      return;
    }
    const ok = window.confirm('Regenerate invite code? Old link will stop working.');
    if (!ok) return;
    const res = await fetch(`/api/lobbies/${lobbyId}/code`, { method: 'POST' });
    const json = await res.json();
    if (res.ok) {
      setShortCode(json.code);
      alert('New short code generated. Use “Copy short link”.');
    } else setErr(json.error ?? 'could not regenerate code');
  }

  const canFinalize = progress.candidateCount > 0 && progress.fullBallots > 0;

  /* ---------- UI ---------- */
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      {/* header card: lobby + links */}
      <Card
        title={<div className="text-xl font-semibold">{title || 'Movie night'}</div>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  alert('Link copied!');
                } catch {
                  alert('Copy failed—copy from the address bar.');
                }
              }}
            >
              Copy invite link
            </Button>
            <Button
              disabled={!shortCode}
              onClick={async () => {
                if (!shortCode) return;
                const shortUrl = `${window.location.origin}/j/${shortCode}`;
                try {
                  await navigator.clipboard.writeText(shortUrl);
                  alert('Short link copied!');
                } catch {
                  alert(shortUrl);
                }
              }}
            >
              Copy short link
            </Button>
            {isHost && (
              <Button onClick={regenerateCode} title="Host only">
                Regenerate code
              </Button>
            )}
          </div>
        }
      >
        <div className="text-sm text-gray-400">
          Full ballots: <span className="font-semibold text-gray-200">{progress.fullBallots}</span> / {progress.memberCount} · Candidates: {progress.candidateCount}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {/* left column: add + ranking */}
        <div className="md:col-span-2 space-y-6">
          {/* Add Candidate + You */}
          <Card title="Add candidate" subtitle="Suggest a movie">
            <div className="flex flex-col gap-3">
              <div className="flex gap-2">
                <Input
                  placeholder="Movie title, e.g., Dune (2021)"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addCandidate()}
                />
                <Button onClick={addCandidate} disabled={loading}>
                  {loading ? 'Adding…' : 'Add'}
                </Button>
              </div>

              <div className="h-px w-full bg-white/10 my-1" />

              <div>
                <div className="mb-2 text-sm font-medium">You</div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Your name (optional)"
                    value={myName}
                    onChange={(e) => setMyName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') void updateName(); }}
                  />
                  <Button onClick={updateName}>
                    Save
                  </Button>
                </div>
              </div>

              {err && <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-2 text-sm text-red-300">{err}</div>}
            </div>
          </Card>

          {/* Ranking with DnD (flat card: no blur → smooth drag) */}
          <Card title="Your ranking" subtitle="Drag or use the arrows. Only complete saved rankings count." frost={false}>
            {!order.length && <div className="text-gray-400">No items to rank yet</div>}

            <Ranking {...{ cands, order, setOrder, isHost, deleteCandidate }} />
            <div className="mt-3">
              <Button onClick={saveRanking} disabled={saving || !order.length}>
                {saving ? 'Saving…' : 'Save ranking'}
              </Button>
              <span role="status" className="ml-3 text-sm text-gray-300">
                {order.length > 0 && !saving && (progress.myIsFull && saved.length === order.length &&
                  order.every((cid, i) => saved[i] === cid) ? 'Ranking saved' : 'Save to count this order')}
              </span>
              {note && <span className="ml-3 text-gray-400">{note}</span>}
            </div>
          </Card>
        </div>

        {/* right column: finalize + members */}
        <div className="space-y-6">
          {userId && <FinalizeCard
            lobbyId={lobbyId}
            cands={cands}
            canFinalize={canFinalize}
            isHost={isHost}
            onPublish={() => {
              void broadcastChannelRef.current?.send({ type: 'broadcast', event: 'result_changed', payload: {} });
            }}
            resultTick={`${progress.revision}:${resultTick}`}
          />}

          <Card title="Members" subtitle="Who’s here">
            {!members.length && <div className="text-gray-400">Nobody here yet</div>}
            <ul className="space-y-1">
              {members.map(m => (
                <li key={m.user_id} className="flex items-center justify-between rounded border px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className={onlineIds.has(m.user_id) ? 'text-green-500' : 'text-gray-400'}>●</span>
                    <span>{m.nickname || 'Guest'}</span>
                  </div>
                  <span className="text-xs uppercase tracking-wide opacity-60">{m.role}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </main>
  );
}
