import nodemailer from 'nodemailer';

const configured = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

const transporter = configured
  ? nodemailer.createTransport({
      service: 'gmail', // smtp.gmail.com:465 over TLS
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

export async function sendMail({ to, subject, text, html }) {
  if (!transporter) {
    // Development fallback so flows can be tested before SMTP details are added.
    console.warn(`[mailer] SMTP not configured. Email to ${to}: ${subject}\n${text}`);
    return;
  }
  await transporter.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
}

const TEMPLATES = {
  verify_email: { subject: 'Verify your email', intro: 'Your email verification code is' },
  reset_password: { subject: 'Your password reset code', intro: 'Your password reset code is' },
};

export function sendOtpEmail(to, code, purpose, minutes) {
  const { subject, intro } = TEMPLATES[purpose];
  return sendMail({
    to,
    subject,
    text: `${intro} ${code}. It expires in ${minutes} minutes.\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>${intro}:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
<p>It expires in ${minutes} minutes.</p>
<p style="color:#666">If you did not request this, you can ignore this email.</p>`,
  });
}
