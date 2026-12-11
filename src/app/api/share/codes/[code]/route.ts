import { handle, resolveAccess, revokeCode } from '@/lib/share/server';

/** Cofa kod: osoby z nim tracą dostęp przy najbliższym żądaniu. */
export async function DELETE(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    await revokeCode(await resolveAccess(request), code);
  });
}
