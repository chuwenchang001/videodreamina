import "dotenv/config";
import { sendMail } from "./auth/email.js";

// 一次性发信连通性测试:发一封测试邮件,验证 Resend 配置可用。
async function main() {
  const to = process.argv[2];
  if (!to) {
    console.error("用法:npx tsx src/email-test.ts <收件邮箱>");
    process.exit(1);
  }
  console.log(`[email-test] from=${process.env.EMAIL_FROM} key=${process.env.RESEND_API_KEY ? "已配置" : "未配置"}`);
  console.log(`[email-test] 发送测试邮件 → ${to}`);
  const res = await sendMail({
    to,
    subject: "VideoDreamina 发信测试",
    text: "这是一封发信连通性测试邮件。如果你收到了它,说明 Resend 配置正常。",
    html: "<p>这是一封 <b>发信连通性测试</b> 邮件。如果你收到了它,说明 Resend 配置正常。</p>",
  });
  console.log(`[email-test] 结果:delivered=${res.delivered}`);
}

main().catch((e) => {
  console.error("[email-test] 失败:", e);
  process.exit(1);
});
