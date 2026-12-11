import { getLog, handle, resolveAccess } from '@/lib/share/server';

/** Dziennik bezpieczeństwa kolekcji (tylko właściciel). */
export async function GET(request: Request) {
  return handle(async () => ({ entries: await getLog(await resolveAccess(request)) }));
}
