import { env } from "../../config/env.js";

export async function sendSmsOtp(phone: string, code: string) {
  const text = `Your Akasavani code is ${code}. It expires in 10 minutes.`;
  if (env.sms.webhookUrl) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (env.sms.webhookAuth) headers.Authorization = env.sms.webhookAuth;
    const res = await fetch(env.sms.webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ phone, code, text }),
    });
    if (!res.ok) {
      throw new Error("SMS provider rejected the code");
    }
    return { delivered: true as const };
  }

  return { delivered: false as const, reason: "not_configured" as const };
}
