// Reads the local Mailpit inbox (http://localhost:8025) so tests can assert on sent email.
const API = "http://localhost:8025/api/v1";

type Summary = { ID: string; Subject: string; To: { Address: string }[] };

export async function waitForEmail(
  to: string,
  timeoutMs = 10_000,
): Promise<{ subject: string; text: string }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${API}/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const body = (await res.json()) as { messages: Summary[] };
    const first = body.messages?.[0];
    if (first) {
      const msg = (await (await fetch(`${API}/message/${first.ID}`)).json()) as {
        Subject: string;
        Text: string;
      };
      return { subject: msg.Subject, text: msg.Text };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email to ${to} arrived in Mailpit within ${timeoutMs}ms`);
}

export async function countEmails(to: string): Promise<number> {
  const res = await fetch(`${API}/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  const body = (await res.json()) as { messages_count?: number; messages: Summary[] };
  return body.messages?.length ?? 0;
}

export function firstUrl(text: string): string {
  const match = text.match(/https?:\/\/\S+/);
  if (!match) throw new Error("No URL in email body");
  return match[0];
}
