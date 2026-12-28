// Render a separate schema for SQL checks on projects without preview branches.
// No API exposure, Realtime publication edits or access to existing lobby data.
import { readFile, readdir } from 'node:fs/promises';

const folder = 'supabase/migrations';
const files = (await readdir(folder)).filter(f => f.endsWith('.sql')).sort();
const migrations = await Promise.all(files.map(f => readFile(folder + '/' + f, 'utf8')));
const sql = migrations.join('\n')
  .replaceAll('movie_private', 'mnn_staging_private')
  .replaceAll('public.', 'mnn_staging.')
  .replaceAll("'public'::regnamespace", "'mnn_staging'::regnamespace")
  .replace(/      if exists \(select from pg_publication where[\s\S]*?      end if;/, '');
if (/\bpublic\.|'public'|pg_publication|alter publication/i.test(sql)) {
  throw new Error('Review schema references before staging');
}
console.log(`create schema mnn_staging;
create schema mnn_staging_private;
revoke all on schema mnn_staging from public, anon, authenticated;
grant usage on schema mnn_staging to service_role;
${sql}`);
