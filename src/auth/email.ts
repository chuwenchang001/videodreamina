// 邮件发送(Resend)。未配 RESEND_API_KEY 时回退为「打日志」,开发即可端到端跑通。
import { Resend } from "resend";

function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

let cached: Resend | null = null;
function client(): Resend {
  if (cached) return cached;
  cached = new Resend(process.env.RESEND_API_KEY);
  return cached;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** 发送邮件;未配 RESEND_API_KEY 时打日志(开发回退,返回 delivered:false)。 */
export async function sendMail(msg: MailMessage): Promise<{ delivered: boolean }> {
  if (!resendConfigured()) {
    console.warn(
      `[auth][email:DEV] RESEND_API_KEY 未配置,邮件未真实发送。\n  to=${msg.to}\n  subject=${msg.subject}\n  ${msg.text}`
    );
    return { delivered: false };
  }
  const from = process.env.EMAIL_FROM || "VideoDreamina <onboarding@resend.dev>";
  const { error } = await client().emails.send({
    from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    ...(msg.html ? { html: msg.html } : {}),
  });
  if (error) throw new Error(`Resend 发送失败:${error.name} - ${error.message}`);
  return { delivered: true };
}
