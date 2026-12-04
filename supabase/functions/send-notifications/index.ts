// Sends queued notification emails, the database's cron job calls this
// Resend when RESEND_API_KEY is set, Mailpit when running locally, otherwise marks them skipped
// Anyone calling it can only flush mail that was already queued, so it needs no login

interface Queued {
  id: string;
  email: string;
  name: string;
  active: boolean;
  title: string;
  body: string;
  link: string | null;
  kind: string;
}

type Outcome = "sent" | "skipped" | "failed";

const env = (key: string) => Deno.env.get(key)?.trim() || undefined;

const SUPABASE_URL = env("SUPABASE_URL") ?? "";
// New projects hand out sb_secret_ keys, older ones a service-role JWT
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY") ?? env("SUPABASE_SECRET_KEY") ?? "";
const RESEND_API_KEY = env("RESEND_API_KEY");
const MAIL_FROM = env("MAIL_FROM") ?? "DRC Inventory <inventory@example.com>";
const isLocal = /kong|localhost|127\.0\.0\.1|host\.docker\.internal/.test(SUPABASE_URL);
// Mailpit's container name on the local Supabase network, then the host's port as a fallback
const MAILPIT_URLS = [env("MAILPIT_URL"), "http://supabase_inbucket_drc-inventory:8025", "http://host.docker.internal:54324"]
  .filter((u): u is string => !!u);

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: SERVICE_KEY };
  // sb_secret_ keys aren't JWTs, the gateway swaps them for one
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`${fn} failed: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function render(n: Queued, appUrl: string) {
  const url = n.link ? new URL(n.link, appUrl).toString() : appUrl;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f7fb;font-family:Segoe UI,Arial,sans-serif;color:#0f1f3a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:12px;border:1px solid #dbe4f0">
<tr><td style="background:#0a4ea6;color:#fff;padding:16px 24px;border-radius:12px 12px 0 0;font-weight:600">DRC Inventory</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 8px">Hi ${escape(n.name.split(" ")[0] ?? n.name)},</p>
<h1 style="font-size:20px;margin:0 0 12px">${escape(n.title)}</h1>
<p style="margin:0 0 20px;line-height:1.5">${escape(n.body)}</p>
<a href="${escape(url)}" style="display:inline-block;background:#0a4ea6;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px">Open the inventory</a>
</td></tr>
<tr><td style="padding:0 24px 20px;font-size:12px;color:#5b6b82">Drones &amp; Robotics Club</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Hi ${n.name},\n\n${n.title}\n\n${n.body}\n\nOpen the inventory: ${url}\n\nDrones & Robotics Club`;
  return { html, text };
}

async function sendResend(n: Queued, appUrl: string): Promise<Outcome> {
  const { html, text } = render(n, appUrl);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: MAIL_FROM, to: [n.email], subject: n.title, html, text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return "sent";
}

async function sendMailpit(n: Queued, appUrl: string): Promise<Outcome> {
  const { html, text } = render(n, appUrl);
  const from = MAIL_FROM.match(/<(.+)>/)?.[1] ?? MAIL_FROM;
  let lastError = "Mailpit not reachable";
  for (const base of MAILPIT_URLS) {
    try {
      const res = await fetch(`${base}/api/v1/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          From: { Email: from, Name: "DRC Inventory" },
          To: [{ Email: n.email, Name: n.name }],
          Subject: n.title,
          HTML: html,
          Text: text,
        }),
      });
      if (res.ok) return "sent";
      lastError = `Mailpit ${res.status}: ${await res.text()}`;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError);
}

Deno.serve(async () => {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return Response.json({ error: "SUPABASE_URL or the service key is missing" }, { status: 500 });
  }
  const transport = RESEND_API_KEY ? "resend" : isLocal ? "mailpit" : "none";
  const totals = { sent: 0, skipped: 0, failed: 0 };

  // Batches of 50 until the queue is empty, capped so one call can't run forever
  for (let round = 0; round < 10; round++) {
    const batch = await rpc<{ appUrl: string; items: Queued[] }>("claim_email_batch", { p_limit: 50 });
    if (!batch.items.length) break;
    for (const n of batch.items) {
      let status: Outcome = "skipped";
      let error: string | null = null;
      try {
        if (!n.active || !n.email) status = "skipped";
        else if (transport === "resend") status = await sendResend(n, batch.appUrl);
        else if (transport === "mailpit") status = await sendMailpit(n, batch.appUrl);
        else error = "No email provider set up yet";
      } catch (e) {
        status = "failed";
        error = e instanceof Error ? e.message : String(e);
      }
      totals[status]++;
      await rpc("finish_email", { p_id: n.id, p_status: status, p_error: error });
    }
  }

  return Response.json({ transport, ...totals });
});
