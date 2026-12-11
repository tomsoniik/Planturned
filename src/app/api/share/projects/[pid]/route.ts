import { NextRequest } from 'next/server';
import { ShareError, deleteProject, getProject, handle, parseProject, putProject, readJson, resolveAccess } from '@/lib/share/server';

type Params = { params: Promise<{ pid: string }> };

/** ?rev=N: gdy serwer ma tę samą wersję, wraca tylko { id, rev, role } (tanie odpytywanie z edytora). */
export async function GET(request: NextRequest, { params }: Params) {
  return handle(async () => {
    const { pid } = await params;
    const ctx = await resolveAccess(request);
    const rev = Number(request.nextUrl.searchParams.get('rev'));
    const project = await getProject(ctx, pid, rev || undefined);
    if (!project) throw new ShareError(404, 'Nie ma takiego projektu');
    return { ...project, role: ctx.role };
  });
}

/** { baseRev, project }: zapis tylko na znanej wersji; inaczej { ok: false, current } do połączenia zmian. */
export async function PUT(request: NextRequest, { params }: Params) {
  return handle(async () => {
    const { pid } = await params;
    const ctx = await resolveAccess(request);
    const body = (await readJson(request)) as { baseRev?: unknown; project?: unknown };
    const baseRev = typeof body.baseRev === 'number' && body.baseRev >= 0 ? Math.floor(body.baseRev) : 0;
    return putProject(ctx, pid, baseRev, parseProject(body.project));
  });
}

/** Usuwa tylko właściciel. */
export async function DELETE(request: NextRequest, { params }: Params) {
  return handle(async () => {
    const { pid } = await params;
    await deleteProject(await resolveAccess(request), pid);
  });
}
