// Explicitly authorized deployment test only. Never sends to customer addresses.
import { pool, transaction, read } from "../dist/server/db.js";
import { enqueueMail } from "../dist/server/mail.js";
import { setTimeout } from "node:timers/promises";

if (!process.argv.includes("--send-test"))
  throw Error("Explicit --send-test required");
try {
  const subject = "Vesta 网站上线验证 [VESTA-560]";
  const job = await transaction(async (db) => {
    const existing = (await db.all("mails")).find((m) => m.subject === subject);
    if (existing) return existing;
    const user = (
      await db.client.query(
        "SELECT id,email FROM users WHERE role='owner' AND email=$1",
        [process.env.MAIL_FROM],
      )
    ).rows[0];
    if (!user)
      throw Error("Sender must be the initialized administrator mailbox");
    return enqueueMail(
      db,
      user.id,
      user.email,
      subject,
      "这是你已授权的网站上线测试邮件。\n网站地址：https://www.vestaww.shop/\n请使用刚才设置的管理员账号登录。此邮件不包含密码或授权码。\n收到此邮件说明网站后台邮件队列已完成真实投递。",
    );
  });
  for (let i = 0; i < 30; i++) {
    const current = await read((db) => db.get("mails", job.id));
    if (current?.status === "sent") {
      console.log(
        "PASS: application worker sent the authorized test email; SMTP accepted it. Inbox receipt must be checked separately.",
      );
      break;
    }
    if (current?.status === "failed" || i === 29)
      throw Error("Test mail not sent; inspect queue status without resending");
    await setTimeout(2000);
  }
} finally {
  await pool.end();
}
