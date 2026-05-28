// Netlify Function: AI生成开发信  POST /api/generate-email
const BASE = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1";
const KEY = process.env.DEEPSEEK_API_KEY || "";

const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };

exports.handler = async function(req) {
  try {
    const b = JSON.parse(req.body || "{}");
    const name = b.name || "there";
    const country = b.country || "";
    const website = b.website || "";
    if (!b.email) return { statusCode: 400, headers: H, body: JSON.stringify({ error: "Missing email" }) };

    const sys = `你是一名从业10年的顶级 B2B 增长黑客与外贸开发信文案专家。你深谙如何避开邮件服务商的垃圾邮件拦截算法，极度厌恶"AI腔调"。你写出的邮件读起来就像真实的、业务繁忙的同行在手机上快速敲出的手写信。

核心规范:
1. 标题: "Introduction: GDS - Steering Rack Manufacturer"
2. 100%纯正地道英语，语气平等自信轻松，用缩写(we're, I've, don't)
3. 禁用词: delve, synergy, elevate, seamless, landscape, robust, esteemed, revolutionary, tailor, hope this finds you well。禁用感叹号
4. 三段式(正文不超过4句, \\n\\n分段): Hi ${name} team, → [Observation]1句话 → [Pitch]1-2句话(液压和机械方向机直接制造商,IATF16949&ISO9001,18个月质保,OEM/ODM,广东星星汽配GDS) → [CTA]低摩擦问句
5. 【关键】邮件中绝不出现"附件(attachment)"、"请查收附件"、"见附件"、"attached"、"check the attachment"等字眼。因为第一封邮件不会带附件。如果表达进一步沟通意愿，用类似: "If interested, I'd be happy to reply with our product catalog and spec sheets" 或 "Happy to send over our catalog if you'd like a closer look — just let me know."
6. 输出纯JSON: {"subject":"...", "body":"..."}`;

    const msg = `请为该公司写开发信:\n公司名: ${name}\n国家: ${country}\n网址: ${website || "N/A"}`;

    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: "deepseek-chat", messages: [{ role: "system", content: sys }, { role: "user", content: msg }], temperature: 0.7, max_tokens: 2048, response_format: { type: "json_object" } }),
    });
    if (!r.ok) throw new Error(`DeepSeek API ${r.status}`);
    const d = await r.json();
    const t = d.choices?.[0]?.message?.content || "{}";
    let p;
    try { p = JSON.parse(t); } catch { p = { subject: "Introduction: GDS - Steering Rack Manufacturer", body: t }; }
    return { statusCode: 200, headers: H, body: JSON.stringify({ success: true, subject: p.subject || "Introduction: GDS - Steering Rack Manufacturer", body: p.body || "" }) };
  } catch (e) {
    return { statusCode: 500, headers: H, body: JSON.stringify({ error: e.message }) };
  }
};
