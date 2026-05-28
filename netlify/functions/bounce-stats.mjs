// Netlify Function: 退信统计  GET/POST /api/bounce-stats
import fs from "node:fs";

const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };
const F = "/tmp/email-stats.json";

function g() { try { if (fs.existsSync(F)) return JSON.parse(fs.readFileSync(F,"utf-8")); } catch {} return { sh:0, sd:0, ts:0, tb:0, cb:0, rb:[], p:false, pr:"" }; }
function s(d) { try { fs.writeFileSync(F, JSON.stringify(d)); } catch {} }

exports.handler = async function(req) {
  // POST = 恢复发送
  if (req.httpMethod === "POST" || req.method === "POST") {
    const st = g(); st.p = false; st.pr = ""; st.cb = 0; s(st);
    return { statusCode: 200, headers: H, body: JSON.stringify({ success: true, message: "发送已恢复" }) };
  }
  // GET = 获取统计
  const st = g();
  const br = st.ts > 0 ? Math.round((st.tb / st.ts) * 10000) / 100 : 0;
  return { statusCode: 200, headers: H, body: JSON.stringify({ sentThisHour: st.sh, sentToday: st.sd, totalSent: st.ts, totalBounces: st.tb, consecutiveBounces: st.cb, bounceRate: br, paused: st.p, pauseReason: st.pr, recentBounces: (st.rb || []).slice(0,10) }) };
};
