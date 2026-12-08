export interface FakeEmail {
  to: string;
  subject: string;
  body: string;
  resetUrl: string;
  sentAt: Date;
}

export const sentEmails: FakeEmail[] = [];

export function clearSentEmails(): void {
  sentEmails.length = 0;
}

/**
 * Simule l'envoi d'un email sans rien envoyer sur le réseau
 * (utile pour les adresses fictives du projet / démo locale).
 */
export async function sendPasswordResetEmail(
  to: string,
  userName: string,
  resetUrl: string
): Promise<void> {
  const subject = 'Réinitialisation de votre mot de passe - MDL Beaussier';
  const body = [
    `Bonjour ${userName},`,
    '',
    'Vous avez demandé la réinitialisation de votre mot de passe sur MDL Beaussier.',
    'Lien temporaire (valable 30 minutes, usage unique) :',
    resetUrl,
    '',
    "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message."
  ].join('\n');

  sentEmails.push({
    to,
    subject,
    body,
    resetUrl,
    sentAt: new Date()
  });

  if (process.env.NODE_ENV !== 'test') {
    console.log('\n================ EMAIL SIMULÉ (NON ENVOYÉ) ================');
    console.log(`À       : ${to}`);
    console.log(`Objet   : ${subject}`);
    console.log(`Lien    : ${resetUrl}`);
    console.log('===========================================================\n');
  }
}
