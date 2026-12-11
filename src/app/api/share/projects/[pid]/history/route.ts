import { handle, listHistory, readJson, resolveAccess, restoreVersion } from '@/lib/share/server';

type Params = { params: Promise<{ pid: string }> };

/** Historia wersji bazy (tylko właściciel). */
export async function GET(request: Request, { params }: Params) {
  return handle(async () => {
    const { pid } = await params;
    return { versions: await listHistory(await resolveAccess(request), pid) };
  });
}

/** { rev }: przywraca wersję z historii jako nową wersję. */
export async function POST(request: Request, { params }: Params) {
  return handle(async () => {
    const { pid } = await params;
    const ctx = await resolveAccess(request);
    const { rev } = (await readJson(request, 1000)) as { rev?: unknown };
    return restoreVersion(ctx, pid, Number(rev));
  });
}
