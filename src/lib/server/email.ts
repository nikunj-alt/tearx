import "server-only";
import net from "node:net";
import tls from "node:tls";

/**
 * Plain-text email (order confirmations and vendor alerts). Uses Resend
 * when RESEND_API_KEY is set, else a plain SMTP server when
 * SMTP_HOST/SMTP_USER/SMTP_PASS are set, else reports not-sent. Never
 * throws: a failed email must not fail a placed order or an admin write,
 * and callers may only claim "sent" when sendPlainEmail returns true.
 *
 * Env (names only, see .env.example):
 *   RESEND_API_KEY, EMAIL_FROM (or RESEND_FROM)
 *   SMTP_HOST, SMTP_PORT (465 implicit TLS / 587 STARTTLS), SMTP_USER,
 *   SMTP_PASS, SMTP_FROM (falls back to EMAIL_FROM / SMTP_USER)
 */

export interface OrderEmailItem {
  name: string;
  qty: number;
  price: number;
}

export interface OrderEmail {
  to: string;
  orderId: string;
  customerName: string;
  items: OrderEmailItem[];
  /** Total charged (merchandise + shipping). */
  total: number;
  merchandiseSubtotal?: number;
  shippingFee?: number;
  paymentMethod: "cod" | "card";
}

/** Env values set via CLI stdin can carry trailing CRLF; trim before use. */
function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function inr(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

export function orderEmailText(order: OrderEmail): { subject: string; text: string } {
  const lines = order.items.map(
    (i) => `- ${i.name} × ${i.qty} — ${inr(i.price * i.qty)}`,
  );
  const payment =
    order.paymentMethod === "cod"
      ? "Payment: Cash on Delivery (COD) — please pay the total when your order arrives."
      : "Payment: Card.";
  return {
    subject: `TeaRX order confirmed — ${order.orderId}`,
    text: [
      `Hi ${order.customerName || "there"},`,
      "",
      `Thank you for ordering from TeaRX. Your order ${order.orderId} is confirmed.`,
      "",
      ...lines,
      "",
      ...(order.merchandiseSubtotal !== undefined && order.shippingFee !== undefined
        ? [
            `Subtotal: ${inr(order.merchandiseSubtotal)}`,
            `Shipping: ${order.shippingFee > 0 ? inr(order.shippingFee) : "Free"}`,
            `Total: ${inr(order.total)} (taxes included)`,
          ]
        : [`Total: ${inr(order.total)} (shipping & taxes included)`]),
      payment,
      "",
      "Turning chai waste into worth — don't waste it, transform it.",
      "TeaRX · https://tearx.vercel.app",
    ].join("\n"),
  };
}

export interface PlainEmail { to: string; subject: string; text: string }

async function sendViaResend(mail: PlainEmail): Promise<boolean> {
  const key = env("RESEND_API_KEY");
  if (!key) return false;
  const from = env("EMAIL_FROM") || env("RESEND_FROM") || "TeaRX <onboarding@resend.dev>";
  const { subject, text } = mail;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [mail.to], subject, text }),
  });
  if (!res.ok) {
    console.warn("email: Resend rejected", res.status);
    return false;
  }
  return true;
}

/** Minimal SMTP client (AUTH LOGIN, implicit TLS or STARTTLS). */
function sendViaSmtp(mail: PlainEmail): Promise<boolean> {
  const host = env("SMTP_HOST");
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS")?.replace(/\s+/g, "");
  if (!host || !user || !pass) return Promise.resolve(false);
  const port = Number(env("SMTP_PORT") || 587);
  // Gmail silently drops / spam-files mail whose header From does not match
  // the authenticated account, so always send as SMTP_USER (display name
  // from SMTP_FROM if it carries one), never a stale EMAIL_FROM address.
  const fromSetting = env("SMTP_FROM") || "";
  const displayName = fromSetting.replace(/<[^>]*>/, "").trim() || "TeaRX";
  const from = `${displayName} <${user}>`;
  const { subject, text } = mail;
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  // Base64-encode the body: raw 8-bit UTF-8 (₹, —) with no
  // Content-Transfer-Encoding is malformed and Gmail may accept then drop it.
  const encodedBody = Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n")
    .trimEnd();
  const message = [
    `From: ${from}`,
    `To: ${mail.to.trim()}`,
    `Reply-To: ${user}`,
    `Subject: ${encodedSubject}`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
    ".",
  ].join("\r\n");

  return new Promise((resolve) => {
    let socket: net.Socket | tls.TLSSocket;
    let step = 0;
    let buffer = "";
    const commands = [
      `EHLO tearx.vercel.app`,
      "AUTH LOGIN",
      Buffer.from(user).toString("base64"),
      Buffer.from(pass).toString("base64"),
      `MAIL FROM:<${user}>`,
      `RCPT TO:<${mail.to.trim()}>`,
      "DATA",
      message,
      "QUIT",
    ];
    const fail = (why: string) => {
      console.warn("email: SMTP failed", why, "step", step);
      try { socket.destroy(); } catch { /* already closed */ }
      resolve(false);
    };
    const timer = setTimeout(() => fail("timeout"), 15000);
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString();
      if (!/\r\n$/.test(buffer) || /^\d{3}-/m.test(buffer.split("\r\n").slice(-2)[0] ?? "")) return;
      const code = Number(buffer.slice(0, 3));
      buffer = "";
      if (code >= 400) { clearTimeout(timer); fail(`server ${code}`); return; }
      if (step === 0 && port !== 465 && !(socket instanceof tls.TLSSocket)) {
        // STARTTLS upgrade after greeting/EHLO on submission ports.
        socket.write("STARTTLS\r\n");
        step = -1;
        return;
      }
      if (step === -1) {
        const plain = socket as net.Socket;
        plain.removeAllListeners("data");
        socket = tls.connect({ socket: plain, servername: host }, () => {
          socket.on("data", onData);
          socket.write(commands[0] + "\r\n");
          step = 1;
        });
        socket.on("error", (e) => fail(e.message));
        return;
      }
      if (step >= commands.length) {
        clearTimeout(timer);
        try { socket.end(); } catch { /* done */ }
        console.log("email: SMTP sent");
        resolve(true);
        return;
      }
      socket.write(commands[step] + "\r\n");
      step += 1;
    };
    socket =
      port === 465
        ? tls.connect({ host, port, servername: host })
        : net.connect({ host, port });
    socket.on("data", onData);
    socket.on("error", (e) => { clearTimeout(timer); fail(e.message); });
  });
}

/** Send one plain-text email. True only when a provider accepted it;
 *  missing config, a rejection and every error read as false. Recipient
 *  header injection is refused outright. */
export async function sendPlainEmail(mail: PlainEmail): Promise<boolean> {
  try {
    const to = mail.to?.trim();
    if (!to || /[\r\n<>]/.test(to) || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(to)) return false;
    const clean = { ...mail, to, subject: mail.subject.replace(/[\r\n]+/g, " ") };
    if (await sendViaResend(clean)) return true;
    return await sendViaSmtp(clean);
  } catch (e) {
    console.warn("email skipped:", e instanceof Error ? e.message : "unknown error");
    return false;
  }
}

export async function sendOrderConfirmationEmail(order: OrderEmail): Promise<void> {
  if (!order.to) return;
  const sent = await sendPlainEmail({ to: order.to, ...orderEmailText(order) });
  if (!sent) console.warn("order email: not sent", order.orderId);
}
