import { handle, listProjects, resolveAccess } from '@/lib/share/server';

/** Wszystkie bazy kolekcji (właściciel albo kod) i rola pytającego. */
export async function GET(request: Request) {
  return handle(async () => {
    const ctx = await resolveAccess(request);
    return { role: ctx.role, ws: ctx.ws, projects: await listProjects(ctx) };
  });
}
