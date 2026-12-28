type Member = { user_id: string; nickname?: string | null };
type Row = { user_id: string; candidate_id: string; position: number };
type Candidate = { id: string; title: string };

// Keep local preferences across reloads, polling and realtime list changes.
export function reconcileOrder(order: string[], ids: string[]) {
  const remaining = new Set(ids);
  return [...order.filter(id => remaining.delete(id)), ...remaining];
}

export function completeBallots(ids: string[], members: Member[], rows: Row[]) {
  const ballots = new Map<string, string[]>();
  if (!ids.length) return ballots;
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const group = grouped.get(row.user_id) ?? [];
    group.push(row);
    grouped.set(row.user_id, group);
  }
  for (const { user_id } of members) {
    const group = grouped.get(user_id);
    if (group?.length !== ids.length) continue;
    const remaining = new Set(ids);
    group.sort((a, b) => a.position - b.position);
    if (group.every((row, i) => row.position === i + 1 && remaining.delete(row.candidate_id))) {
      ballots.set(user_id, group.map(row => row.candidate_id));
    }
  }
  return ballots;
}

export function borda(candidates: Candidate[], members: Member[], rows: Row[]) {
  const ballots = completeBallots(candidates.map(c => c.id), members, rows);
  if (!ballots.size) return null;
  const n = candidates.length;
  const totals = new Map(candidates.map(({ id, title }) => [id, {
    id, title, score: 0, histogram: Array<number>(n).fill(0),
  }]));
  for (const ranking of ballots.values()) {
    ranking.forEach((id, i) => {
      const movie = totals.get(id)!;
      movie.score += n - i;
      movie.histogram[i]++;
    });
  }
  const ranked = [...totals.values()].sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    for (let i = 0; i < n; i++) {
      const delta = b.histogram[i] - a.histogram[i];
      if (delta) return delta;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const names = new Map(members.map(m => [m.user_id, m.nickname]));
  return {
    winner_candidate_id: ranked[0].id,
    scores: Object.fromEntries(ranked.map(c => [c.id, c.score])),
    details: {
      method: 'borda',
      tie_breaker: 'lexicographic_positions_then_id',
      ranked_ids: ranked.map(c => c.id),
      candidates: ranked.map(c => ({ ...c, firsts: c.histogram[0] })),
      voters: Array.from(ballots, ([user_id, ranking]) => ({
        user_id, nickname: names.get(user_id) ?? null, ranking,
      })),
    },
  };
}
