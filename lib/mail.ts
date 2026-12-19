import nodemailer, { type Transporter } from 'nodemailer';

type MailConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
};

type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

let cachedTransport: { key: string; transporter: Transporter } | null = null;

function readConfig(): MailConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT ?? 587);
  if (!host || !user || !pass || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return {
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from: process.env.SMTP_FROM?.trim() || user,
  };
}

export function mailConfigured(): boolean {
  return readConfig() !== null;
}

function transporter(): { config: MailConfig; transport: Transporter } {
  const config = readConfig();
  if (!config) throw Object.assign(new Error('Email service is not configured'), { status: 503 });
  const key = [config.host, config.port, config.secure, config.user, config.from].join('|');
  if (!cachedTransport || cachedTransport.key !== key) {
    cachedTransport = {
      key,
      transporter: nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        requireTLS: !config.secure && config.port === 587,
        auth: { user: config.user, pass: config.pass },
        connectionTimeout: 15000,
        greetingTimeout: 10000,
        socketTimeout: 25000,
      }),
    };
  }
  return { config, transport: cachedTransport.transporter };
}

export async function sendMail(message: MailMessage): Promise<void> {
  const { config, transport } = transporter();
  const to = message.to.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to) || to.length > 254) {
    throw Object.assign(new Error('Invalid recipient address'), { status: 400 });
  }
  await transport.sendMail({
    from: config.from,
    to,
    subject: message.subject.replace(/[\r\n]+/g, ' ').slice(0, 200),
    text: message.text,
    html: message.html,
  });
}

export async function verifyMail(): Promise<boolean> {
  const { transport } = transporter();
  await transport.verify();
  return true;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return 'your email';
  const visible = local.length <= 2 ? local[0] ?? '' : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - visible.length)))}@${domain}`;
}
