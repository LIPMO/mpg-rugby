import nodemailer from 'nodemailer';
import { config } from './config.ts';

const transporter = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

export async function sendMail(to: string, subject: string, text: string, log: (msg: string) => void): Promise<void> {
  if (!transporter) {
    // Pas de SMTP configuré (bêta) : on affiche le message dans les logs du serveur.
    log(`[E-MAIL NON ENVOYÉ — SMTP non configuré] À: ${to} | ${subject}\n${text}`);
    return;
  }
  await transporter.sendMail({ from: config.smtp.from, to, subject, text });
}
