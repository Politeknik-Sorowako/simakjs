import { createSign } from 'node:crypto';
import { getEmailFrom } from '../utils/email';

export interface SendMailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  fromEmail?: string;
}

export interface SendMailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  provider: 'google_workspace' | 'resend' | 'noop';
}

// In-memory cache untuk Google Access Token
let cachedGoogleToken: { accessToken: string; expiresAtMs: number } | null = null;

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Buat RFC 2822 formatted raw MIME message
 */
function buildRfc2822Mime(options: {
  fromName: string;
  fromEmail: string;
  to: string[];
  subject: string;
  html: string;
  text?: string;
}): string {
  const boundary = `__SIMAK_BOUNDARY_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}__`;
  const encodedSubject = `=?UTF-8?B?${Buffer.from(options.subject, 'utf-8').toString('base64')}?=`;
  const encodedFromName = `=?UTF-8?B?${Buffer.from(options.fromName, 'utf-8').toString('base64')}?=`;

  const headers = [
    `From: ${encodedFromName} <${options.fromEmail}>`,
    `To: ${options.to.join(', ')}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Date: ${new Date().toUTCString()}`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const plainText =
    options.text ||
    options.html
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const bodyParts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(plainText, 'utf-8').toString('base64'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(options.html, 'utf-8').toString('base64'),
    '',
    `--${boundary}--`,
  ];

  return `${headers.join('\r\n')}\r\n\r\n${bodyParts.join('\r\n')}`;
}

/**
 * Mendapatkan Access Token dari Google OAuth2 menggunakan Service Account JWT (RS256)
 * dengan Domain-Wide Delegation (DWD) mengimpersonasi sub (GOOGLE_WORKSPACE_SENDER).
 */
async function getGoogleWorkspaceAccessToken(): Promise<string> {
  const nowMs = Date.now();
  if (cachedGoogleToken && cachedGoogleToken.expiresAtMs > nowMs + 60000) {
    return cachedGoogleToken.accessToken;
  }

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  let privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  const impersonatedUser = process.env.GOOGLE_WORKSPACE_SENDER?.trim() || 'simak@politekniksorowako.ac.id';

  if (!clientEmail || !privateKey) {
    throw new Error('Konfigurasi Google Service Account (EMAIL / PRIVATE_KEY) belum lengkap.');
  }

  // Strip wrapping quotes if passed literally through shell or docker
  if (
    (privateKey.startsWith('"') && privateKey.endsWith('"')) ||
    (privateKey.startsWith("'") && privateKey.endsWith("'"))
  ) {
    privateKey = privateKey.slice(1, -1);
  }

  // Handle formatted escaped newlines "\\n"
  if (privateKey.includes('\\n')) {
    privateKey = privateKey.replace(/\\n/g, '\n');
  }

  const nowSec = Math.floor(nowMs / 1000);
  const jwtHeader = {
    alg: 'RS256',
    typ: 'JWT',
  };

  const jwtPayload = {
    iss: clientEmail,
    sub: impersonatedUser,
    scope: 'https://www.googleapis.com/auth/gmail.send',
    aud: 'https://oauth2.googleapis.com/token',
    exp: nowSec + 3600,
    iat: nowSec,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(jwtHeader));
  const encodedPayload = base64UrlEncode(JSON.stringify(jwtPayload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey);
  const jwtAssertion = `${signingInput}.${base64UrlEncode(signature)}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwtAssertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Gagal menukar JWT Google Token (${tokenRes.status}): ${errText}`);
  }

  const tokenData = (await tokenRes.json()) as { access_token: string; expires_in: number };
  cachedGoogleToken = {
    accessToken: tokenData.access_token,
    expiresAtMs: nowMs + (tokenData.expires_in || 3600) * 1000,
  };

  return cachedGoogleToken.accessToken;
}

export class MailService {
  /**
   * Cek apakah Google Workspace API aktif & terkonfigurasi
   */
  static isGoogleWorkspaceConfigured(): boolean {
    return Boolean(
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim(),
    );
  }

  /**
   * Kirim email dengan prioritas Google Workspace API > Resend fallback.
   */
  static async send(options: SendMailOptions): Promise<SendMailResult> {
    if (process.env.NODE_ENV === 'test') {
      return { success: true, provider: 'noop' };
    }

    const recipients = Array.isArray(options.to) ? options.to : [options.to];
    const fromEmail =
      options.fromEmail || process.env.GOOGLE_WORKSPACE_SENDER?.trim() || 'simak@politekniksorowako.ac.id';
    const fromName = options.fromName || 'SIMAK Politeknik Sorowako';

    // 1. Prioritas Utama: Google Workspace API (Gmail API v1)
    if (this.isGoogleWorkspaceConfigured()) {
      console.log(
        `[MailService] Mengirim email ke ${recipients.join(', ')} via Google Workspace API (${fromEmail})...`,
      );
      try {
        const accessToken = await getGoogleWorkspaceAccessToken();
        const rawMime = buildRfc2822Mime({
          fromName,
          fromEmail,
          to: recipients,
          subject: options.subject,
          html: options.html,
          text: options.text,
        });

        const rawBase64Url = base64UrlEncode(rawMime);
        const gmailRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(fromEmail)}/messages/send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ raw: rawBase64Url }),
          },
        );

        if (!gmailRes.ok) {
          const errData = await gmailRes.text();
          throw new Error(`Gmail API error ${gmailRes.status}: ${errData}`);
        }

        const data = (await gmailRes.json()) as { id?: string };
        return {
          success: true,
          messageId: data.id,
          provider: 'google_workspace',
        };
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Google Workspace send failed';
        console.error('[MailService] Google Workspace sending error:', errorMsg);

        if (process.env.RESEND_API_KEY) {
          console.warn(
            `[MailService] Google Workspace gagal (${errorMsg}), mencoba fallback Resend API untuk ${recipients.join(', ')}...`,
          );
          const resendRes = await this.sendViaResend(options, recipients, fromName, options.fromEmail);
          if (resendRes.success) {
            return resendRes;
          }
          return {
            success: false,
            error: `Google Workspace error: ${errorMsg}; Resend fallback error: ${resendRes.error || 'unknown'}`,
            provider: 'resend',
          };
        }

        return {
          success: false,
          error: `Google Workspace API error: ${errorMsg}`,
          provider: 'google_workspace',
        };
      }
    }

    // 2. Fallback: Resend API (jika Google Workspace tidak dikonfigurasi)
    if (process.env.RESEND_API_KEY) {
      console.warn(
        `[MailService] Google Workspace tidak dikonfigurasi. Menggunakan fallback Resend API untuk ${recipients.join(', ')}...`,
      );
      return this.sendViaResend(options, recipients, fromName, options.fromEmail);
    }

    console.warn('[MailService] Tidak ada provider email (Google Workspace/Resend) yang dikonfigurasi.');
    return {
      success: false,
      error: 'Penyedia email belum dikonfigurasi pada server.',
      provider: 'noop',
    };
  }

  private static async sendViaResend(
    options: SendMailOptions,
    recipients: string[],
    fromName: string,
    fromEmail?: string,
  ): Promise<SendMailResult> {
    try {
      const { Resend } = await import('resend');
      const resend = new Resend(process.env.RESEND_API_KEY);
      const fromHeader = fromEmail ? `${fromName} <${fromEmail}>` : getEmailFrom();
      const { data, error } = await resend.emails.send({
        from: fromHeader,
        to: recipients,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });

      if (error) {
        return {
          success: false,
          error: error.message,
          provider: 'resend',
        };
      }

      return {
        success: true,
        messageId: data?.id,
        provider: 'resend',
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Resend error',
        provider: 'resend',
      };
    }
  }
}
