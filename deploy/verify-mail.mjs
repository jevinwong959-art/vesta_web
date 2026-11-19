import nodemailer from "nodemailer";

if (!process.env.SMTP_URL) throw Error("SMTP_URL is required");
const transport = nodemailer.createTransport(process.env.SMTP_URL);
try {
  await transport.verify();
  console.log(
    "SMTP TLS connection and authentication verified; no message sent.",
  );
} catch (error) {
  // Never echo a connection string, credentials, or complete SMTP transcript.
  console.error(
    "SMTP verification failed:",
    error.code || "unknown",
    error.responseCode || "",
  );
  process.exitCode = 1;
} finally {
  transport.close();
}
