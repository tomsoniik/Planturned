import { handle, resolveAccess, rotateKey } from '@/lib/share/server';

/** Nowy klucz właściciela; stary przestaje działać od razu. */
export async function POST(request: Request) {
  return handle(async () => rotateKey(await resolveAccess(request)));
}
