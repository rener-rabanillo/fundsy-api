import nodemailer from 'nodemailer';
import env from '../config/env.js';

// SMTP through nodemailer when SMTP_URL is set (required in production). In development without SMTP_URL the
// message is built but not sent, and printed to the console instead, so OTPs can be read while testing.
const transport = env.smtpUrl ? nodemailer.createTransport(env.smtpUrl) : nodemailer.createTransport({ jsonTransport: true });

/**
 * @param {{ to: string, subject: string, text: string, html: string }} message
 */
const sendMail = async ({ to, subject, text, html }) => {
	await transport.sendMail({ from: env.mailFrom, to, subject, text, html });
	if (!env.smtpUrl) {
		console.log(`[mail] SMTP_URL is not set: printing instead of sending.\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
	}
};

export { sendMail };
