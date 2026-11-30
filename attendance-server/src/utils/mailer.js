// Sends the sign-in code of the owner by email.
// The settings live in the .env file of the server (never share that file):
//   SMTP_HOST=smtp.gmail.com
//   SMTP_PORT=465
//   SMTP_USER=the email the server sends from
//   SMTP_PASS=the app password of that email
//   SMTP_FROM=the email the server sends from (optional, the same as SMTP_USER if left out)
const nodemailer = require('nodemailer');

let transporter = null;

const configured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

async function sendOtp(to, code) {
  if (!configured()) {
    // Only while testing: with no email settings the code is shown in the server window
    if (process.env.NODE_ENV === 'production') throw new Error('Email is not set up (SMTP_* in the .env file)');
    console.log(`[sign-in code] Email is not set up, so the code for ${to} is shown here: ${code}`);
    return;
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await getTransporter().sendMail({
    from,
    to,
    subject: 'كود الدخول | Sign-in code',
    text: `كود الدخول بتاعك: ${code}\nصالح 10 دقايق ويشتغل مرة واحدة. لو مش انت اللي طلبته، تجاهل الرسالة.\n\nYour sign-in code: ${code}\nValid for 10 minutes, one use only. If it was not you, ignore this message.`,
    html: `<div style="font-family:Arial,sans-serif;text-align:center;direction:rtl">
      <p>كود الدخول بتاعك</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700;direction:ltr">${code}</p>
      <p>صالح 10 دقايق ويشتغل مرة واحدة. لو مش انت اللي طلبته، تجاهل الرسالة.</p>
      <hr>
      <p style="direction:ltr">Your sign-in code. Valid for 10 minutes, one use only. If it was not you, ignore this message.</p>
    </div>`,
  });
}

module.exports = { sendOtp, configured };