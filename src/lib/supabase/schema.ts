// Fixed at build time for both the server Data API and browser Realtime client.
export const lobbySchema = process.env.NEXT_PUBLIC_LOBBY_SCHEMA === 'mnn_staging'
  ? 'mnn_staging' : 'public';
