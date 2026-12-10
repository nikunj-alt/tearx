import "server-only";
import net from "node:net";
import tls from "node:tls";

/**
 * Order confirmation email. Uses Resend when RESEND_API_KEY is set, else a
 * plain SMTP server when SMTP_HOST/SMTP_USER/SMTP_PASS are set, else skips
 * silently. Never throws: a failed email must not fail a placed order.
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
  total: number;
  paymentMethod: "cod" | "card";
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
      `Total: ${inr(order.total)} (shipping & taxes included)`,
      payment,
      "",
      "Turning chai waste into worth — don't waste it, transform it.",
      "TeaRX · https://tearx.vercel.app",
    ].join("\n"),
  };
}

async function sendViaResend(order: OrderEmail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const from = process.env.EMAIL_FROM || process.env.RESEND_FROM || "TeaRX <onboarding@resend.dev>";
  const { subject, text } = orderEmailText(order);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [order.to], subject, text }),
  });
  if (!res.ok) {
    console.warn("order email: Resend rejected", res.status);
    return false;
  }
  return true;
}

/** Minimal SMTP client (AUTH LOGIN, implicit TLS or STARTTLS). */
function sendViaSmtp(order: OrderEmail): Promise<boolean> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return Promise.resolve(false);
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM || process.env.EMAIL_FROM || user;
  const { subject, text } = orderEmailText(order);
  const message = [
    `From: ${from}`,
    `To: ${order.to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "",
    text.replace(/\n/g, "\r\n"),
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
      `MAIL FROM:<${from.replace(/.*<([^>]+)>.*/, "$1")}>`,
      `RCPT TO:<${order.to}>`,
      "DATA",
      message,
      "QUIT",
    ];
    const fail = () => {
      try { socket.destroy(); } catch { /* already closed */ }
      resolve(false);
    };
    const timer = setTimeout(fail, 15000);
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString();
      if (!/\r\n$/.test(buffer) || /^\d{3}-/m.test(buffer.split("\r\n").slice(-2)[0] ?? "")) return;
      const code = Number(buffer.slice(0, 3));
      buffer = "";
      if (code >= 400) { clearTimeout(timer); fail(); return; }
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
        socket.on("error", fail);
        return;
      }
      if (step >= commands.length) {
        clearTimeout(timer);
        try { socket.end(); } catch { /* done */ }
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
    socket.on("error", () => { clearTimeout(timer); fail(); });
  });
}

export async function sendOrderConfirmationEmail(order: OrderEmail): Promise<void> {
  try {
    if (!order.to) return;
    if (await sendViaResend(order)) return;
    await sendViaSmtp(order);
  } catch (e) {
    console.warn("order email skipped:", e instanceof Error ? e.message : "unknown error");
  }
}
