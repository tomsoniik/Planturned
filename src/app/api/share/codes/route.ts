import { createCode, handle, listCodes, readJson, resolveAccess, revokeAllCodes } from '@/lib/share/server';

/** Kody dostępu właściciela. */
export async function GET(request: Request) {
  return handle(async () => ({ codes: await listCodes(await resolveAccess(request)) }));
}

/** { label?, role? }: nowy kod do wszystkich baz; role "view" = tylko podgląd. */
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await resolveAccess(request);
    const body = (await readJson(request, 10_000)) as { label?: unknown; role?: unknown };
    return createCode(ctx, body.label, body.role);
  });
}

/** Awaryjnie: cofa wszystkie kody. */
export async function DELETE(request: Request) {
  return handle(async () => revokeAllCodes(await resolveAccess(request)));
}
