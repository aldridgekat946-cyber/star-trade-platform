// Netlify Function: SMTP发送邮件(含速率限制)  POST /api/send-email
import nodemailer from "nodemailer";
import fs from "node:fs";

const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };
const F = "/tmp/email-stats.json";

function g() { try { if (fs.existsSync(F)) return JSON.parse(fs.readFileSync(F,"utf-8")); } catch {} return { sh:0, sd:0, ts:0, tb:0, cb:0, lh:Date.now(), ld:Date.now(), rb:[], p:false, pr:"" }; }
function s(d) { try { fs.writeFileSync(F, JSON.stringify(d)); } catch {} }

exports.handler = async function(req) {
  try {
    const b = JSON.parse(req.body || "{}");
    if (!b.smtpHost || !b.smtpPort || !b.smtpUser || !b.to || !b.subject) return { statusCode: 400, headers: H, body: JSON.stringify({ error: "Missing required fields" }) };

    const st = g();
    const n = Date.now();
    if (n - st.lh > 3600000) { st.sh = 0; st.lh = n; }
    if (n - st.ld > 86400000) { st.sd = 0; st.ld = n; }

    if (st.p) return { statusCode: 429, headers: H, body: JSON.stringify({ error: st.pr || "已暂停" }) };
    if (st.sd >= 200) return { statusCode: 429, headers: H, body: JSON.stringify({ error: "已达每日上限(200封)" }) };
    if (st.sh >= 50) return { statusCode: 429, headers: H, body: JSON.stringify({ error: "已达每小时上限(50封)" }) };

    const t = nodemailer.createTransport({ host: b.smtpHost, port: Number(b.smtpPort), secure: Number(b.smtpPort) === 465, auth: { user: b.smtpUser, pass: b.smtpPass }, tls: { rejectUnauthorized: false } });
    const info = await t.sendMail({ from: b.smtpUser, to: b.to, subject: b.subject, text: b.text, html: b.html });

    st.sh++; st.sd++; st.ts++; st.cb = 0; s(st);
    return { statusCode: 200, headers: H, body: JSON.stringify({ success: true, messageId: info.messageId }) };
  } catch (e) {
    try { const b = JSON.parse(req.body || "{}"); if (b.to) { const st = g(); st.tb++; st.cb++; st.rb.unshift({ email: b.to, reason: e.message, time: Date.now() }); st.rb = st.rb.slice(0,50); if (st.cb >= 5) { st.p = true; st.pr = `连续退信${st.cb}封,已自动暂停`; } s(st); } } catch {}
    return { statusCode: 500, headers: H, body: JSON.stringify({ error: e.message }) };
  }
};
