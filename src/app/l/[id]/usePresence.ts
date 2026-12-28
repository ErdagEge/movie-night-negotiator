import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

// Presence only indicates connectivity. Names and roles come from membership rows.
export function usePresence(lobbyId: string, userId: string) {
  const [online, setOnline] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!userId) return;
    const client = createClient();
    const channel = client.channel(`presence:lobby:${lobbyId}`, {
      config: { presence: { key: userId } },
    });
    let active = true;
    channel.on('presence', { event: 'sync' }, () => {
      if (active) setOnline(new Set(Object.keys(channel.presenceState())));
    }).subscribe(status => {
      if (active && status === 'SUBSCRIBED') void channel.track({ userId });
    });
    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [lobbyId, userId]);
  return online;
}
