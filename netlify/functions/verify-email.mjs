// Netlify Function: 多层邮箱验证  POST /api/verify-email
import dns from "node:dns/promises";

const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };

const DISPOSABLE = new Set(["mailinator.com","guerrillamail.com","tempmail.com","10minutemail.com","yopmail.com","throwaway.email","sharklasers.com","trashmail.com","temp-mail.org","fakeinbox.com","dispostable.com","maildrop.cc","getnada.com","spamgourmet.com","mailexpire.com","tempmail.net"]);
const ROLES = ["info","sales","admin","support","contact","hello","marketing","help","service","office","mail","email","noreply","no-reply","postmaster","abuse","webmaster"];

function syntaxOk(e) { return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(e.trim()); }
function isDisposable(d) { return DISPOSABLE.has(d.toLowerCase()); }
function isRole(l) { const lo = l.toLowerCase(); return ROLES.some(p => lo === p || lo.startsWith(p+".")); }

exports.handler = async function(req) {
  try {
    const { email } = JSON.parse(req.body || "{}");
    if (!email) return { statusCode: 400, headers: H, body: JSON.stringify({ error: "Missing email" }) };

    const t = email.trim();
    if (!syntaxOk(t)) return { statusCode: 200, headers: H, body: JSON.stringify({ email: t, valid: false, score: 0, checks: { syntax: false, mxRecords: false, disposable: false, roleBased: false }, warnings: ["邮箱格式无效"] }) };

    const [lp, dom] = t.split("@");
    const w = [];
    if (isDisposable(dom)) w.push("一次性/临时邮箱域名");
    if (isRole(lp)) w.push("角色邮箱(如info@/sales@)退信率偏高");

    let mx = false;
    try { const rec = await dns.resolveMx(dom); mx = rec && rec.length > 0; } catch {}

    if (!mx) w.push("域名无MX记录");

    let sc = 100;
    if (!mx) sc -= 50;
    if (isDisposable(dom)) sc -= 40;
    if (isRole(lp)) sc -= 10;

    return { statusCode: 200, headers: H, body: JSON.stringify({ email: t, valid: mx && !isDisposable(dom), score: Math.max(0, sc), checks: { syntax: true, mxRecords: mx, disposable: isDisposable(dom), roleBased: isRole(lp) }, warnings: w, reason: w.length > 0 ? w.join("; ") : undefined }) };
  } catch {
    return { statusCode: 200, headers: H, body: JSON.stringify({ valid: true, reason: "Server error - bypassed" }) };
  }
};
