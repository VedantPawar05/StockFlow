import nodemailer from 'nodemailer';

interface SendEmailParams {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function getAppUrl(): string {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export function isEmailConfigured(): boolean {
  return Boolean(
    process.env.EMAIL_HOST &&
      process.env.EMAIL_PORT &&
      process.env.EMAIL_FROM
  );
}

export async function sendEmail(params: SendEmailParams): Promise<{ sent: boolean; mode: 'smtp' | 'console' }> {
  if (!isEmailConfigured()) {
    console.info(
      `[StockFlow Email Dev Preview]\nTo: ${params.to}\nSubject: ${params.subject}\n${params.text}\n---`
    );
    return { sent: true, mode: 'console' };
  }

  const port = Number(process.env.EMAIL_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port,
    secure: port === 465,
    auth:
      process.env.EMAIL_USER && process.env.EMAIL_PASSWORD
        ? {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASSWORD,
          }
        : undefined,
  });

  await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });

  return { sent: true, mode: 'smtp' };
}

export async function sendVerificationEmail(email: string, fullName: string, rawToken: string) {
  const verifyUrl = `${getAppUrl()}/login?verifyToken=${encodeURIComponent(rawToken)}`;
  return sendEmail({
    to: email,
    subject: 'Verify your StockFlow account email',
    text: `Hello ${fullName},\n\nVerify your StockFlow email by opening:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
    html: `<p>Hello ${fullName},</p><p>Verify your StockFlow email address by clicking the link below:</p><p><a href="${verifyUrl}">Verify Email Address</a></p><p>This link expires in 24 hours.</p>`,
  });
}

export async function sendPasswordResetEmail(email: string, fullName: string, rawToken: string) {
  const resetUrl = `${getAppUrl()}/login?resetToken=${encodeURIComponent(rawToken)}`;
  return sendEmail({
    to: email,
    subject: 'Reset your StockFlow password',
    text: `Hello ${fullName},\n\nReset your StockFlow password using this link:\n${resetUrl}\n\nThis link expires in 1 hour. If you did not request this, ignore this email.`,
    html: `<p>Hello ${fullName},</p><p>Reset your StockFlow password by clicking the link below:</p><p><a href="${resetUrl}">Reset Password</a></p><p>This link expires in 1 hour. If you did not request this, ignore this email.</p>`,
  });
}

export async function sendTeamInviteEmail(params: {
  email: string;
  companyName: string;
  inviterName: string;
  role: string;
  rawToken: string;
}) {
  const inviteUrl = `${getAppUrl()}/login?inviteToken=${encodeURIComponent(params.rawToken)}`;
  const roleLabel = params.role.replace('_', ' ');
  return sendEmail({
    to: params.email,
    subject: `You're invited to join ${params.companyName} on StockFlow`,
    text: `Hello,\n\n${params.inviterName} invited you to join ${params.companyName} on StockFlow as ${roleLabel}.\n\nAccept your invitation here:\n${inviteUrl}\n\nThis invitation expires in 7 days.`,
    html: `<p>Hello,</p><p><strong>${params.inviterName}</strong> invited you to join <strong>${params.companyName}</strong> on StockFlow as <strong>${roleLabel}</strong>.</p><p><a href="${inviteUrl}">Accept Invitation</a></p><p>This invitation expires in 7 days.</p>`,
  });
}
