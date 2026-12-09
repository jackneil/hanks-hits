/**
 * A short-lived live ticket for a multiplayer socket (scripts/live/play.ts).
 *
 * The ticket endpoint wants to know which account this page thinks it is
 * (or none), exactly like the notifications socket (LiveProvider.tsx). That
 * stays between this page and our own server: the play socket drops the
 * account from the ticket and never sees who anyone is.
 */
export async function fetchLiveTicket(): Promise<string> {
  const session = (await fetch("/api/auth/session", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)) as { user?: { id?: string } } | null;
  const response = await fetch("/api/live-ticket", {
    method: "POST",
    cache: "no-store",
    headers: { "x-hh-expected-owner": session?.user?.id ?? "" },
  });
  if (!response.ok) throw new Error("ticket");
  const { ticket } = (await response.json()) as { ticket: string };
  return ticket;
}
