import { createWorkspace, handle } from '@/lib/share/server';

/** Tworzy kolekcję właściciela przy pierwszym kodzie. Klucz zostaje w jego przeglądarce. Limit: kilka na godzinę z jednego IP. */
export async function POST(request: Request) {
  return handle(() => createWorkspace(request));
}
