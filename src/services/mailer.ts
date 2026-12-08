import nodemailer from 'nodemailer';

export interface SentEmailRecord {
  to: string;
  subject: string;
  text: string;
  html: string;
  resetUrl: string;
}

export const sentEmails: SentEmailRecord[] = [];

export function clearSentEmails(): void {
  sentEmails.length = 0;
}

function createTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass }
  });
}

export async function sendPasswordResetEmail(
  to: string,
  userName: string,
  resetUrl: string
): Promise<void> {
  const from = process.env.MAIL_FROM || 'MDL Beaussier <no-reply@beaussier.fr>';
  const subject = 'Réinitialisation de votre mot de passe - MDL Beaussier';

  const text = [
    `Bonjour ${userName},`,
    '',
    'Vous avez demandé la réinitialisation de votre mot de passe sur MDL Beaussier.',
    'Utilisez le lien ci-dessous (valable 30 minutes, à usage unique) :',
    resetUrl,
    '',
    "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email."
  ].join('\n');

  const html = `
    <p>Bonjour ${userName},</p>
    <p>Vous avez demandé la réinitialisation de votre mot de passe sur <strong>MDL Beaussier</strong>.</p>
    <p>Cliquez sur le lien ci-dessous (valable <strong>30 minutes</strong>, à <strong>usage unique</strong>) :</p>
    <p><a href="${resetUrl}">${resetUrl}</a></p>
    <p>Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email.</p>
  `;

  if (process.env.NODE_ENV === 'test') {
    sentEmails.push({ to, subject, text, html, resetUrl });
    return;
  }

  const transporter = createTransporter();
  if (!transporter) {
    console.log('--- EMAIL RÉINITIALISATION MOT DE PASSE (SMTP non configuré) ---');
    console.log(`À : ${to}`);
    console.log(`Lien (valable 30 min, usage unique) : ${resetUrl}`);
    console.log('----------------------------------------------------------------');
    return;
  }

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html
  });
}
