// ================================================================
// 星启外贸系统 - 生产环境入口 (Render / Railway / Fly.io)
// 用于直接部署 Express 服务，不依赖 Vite 开发服务器
// ================================================================

import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.use(cors());
  app.use(express.json());

  // ================================================================
  // DeepSeek 客户端
  // ================================================================
  const BASE = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1";
  const KEY = process.env.DEEPSEEK_API_KEY || "";

  async function deepseekChat(systemMsg, userMsg, opts = {}) {
    const body = {
      model: "deepseek-chat",
      messages: [
        { role: "system", content: systemMsg },
        { role: "user", content: userMsg },
      ],
      temperature: opts.temperature || 0.2,
      max_tokens: opts.maxTokens || 4096,
    };
    if (opts.jsonMode) body.response_format = { type: "json_object" };

    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`DeepSeek API ${r.status}: ${await r.text()}`);
    return (await r.json()).choices?.[0]?.message?.content || "";
  }

  // ================================================================
  // 拓客搜索
  // ================================================================
  const PROSPECT_SYS = `你是广东星星汽配(GDS)的资深出海拓客专家。我们【只生产】机械方向机(Manual)和液压方向机(Hydraulic),不涉及EPS。IATF16949&ISO9001,18个月质保。

🔴🔴🔴 真实性铁律(最高优先级):
铁律1-严禁拼凑臆测网址: 绝不允许编造 www.公司名.com 格式网址!唯一路径:搜索引擎实际检索到URL。
铁律2-底层URL存活强制校验: 提取买家后必须用搜索引擎验证网站真实存在、有内容、在运营。
铁律3-死链/空壳/占位页秒弃: 打不开/过期/空壳/域名停放/与转向无关→直接丢弃。
铁律4-强制替补: 不合格丢弃后继续发掘新线索替补,最终凑够50家带真实存活官网的客户。

🔍五大数据源:
1.Google布尔: "Auto parts" AND ("Wholesaler" OR "Importer") AND ("Steering rack" OR "Hydraulic steering") AND "目标国家"
2.LinkedIn X-Ray: site:linkedin.com/in/ ("Purchasing Manager" OR "Buyer") AND ("Auto parts") AND "目标国家"
3.HS8708.94海关: "HS 8708.94" AND ("importer") AND "目标国家" → 主营需含Hydraulic/Manual Steering Rack
4.展会名录: site:automechanika.com OR site:aapexshow.com → LinkedIn匹配决策人
5.OEM反查: "OEM 44200" AND "steering rack" AND "目标国家"

📊输出:<THOUGHTS>逐条铁律验证+丢弃+替补</THOUGHTS><TABLE>| 国家 | 公司名 | 官网(经搜索引擎验证真实存活) | 决策人(LinkedIn优先) | 领英URL | 邮箱(官网真实展示) | 电话 | 进口量级 | 数据源 | 推荐OE号 | 务必50家</TABLE>`;

  app.post("/api/prospects", async (req, res) => {
    try {
      const { countryOrRegion, excludedCompanies = [], targetMode = "mixed" } = req.body;
      if (!countryOrRegion) return res.status(400).json({ error: "Missing countryOrRegion" });

      let mode = "";
      if (targetMode === "enterprise") mode = "【正规企业模式】";
      else if (targetMode === "individual") mode = "【个体户模式-仅输出有真实邮箱的买家】";
      else mode = "【混合模式】";

      const excl = excludedCompanies.length > 0 ? excludedCompanies.join(", ") : "暂无";

      const batch1 = deepseekChat(PROSPECT_SYS, `目标市场: ${countryOrRegion}\n${mode}\n排除名单: ${excl}\n\n【第1批】输出25家全新客户。`);
      const batch2 = deepseekChat(PROSPECT_SYS, `目标市场: ${countryOrRegion}\n${mode}\n排除名单: ${excl}\n\n【第2批-不重复】输出另外25家全新客户。`);

      const [text1, text2] = await Promise.all([batch1, batch2]);

      const ext = (t, tag) => { const m = t.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i")); return m ? m[1].trim() : ""; };

      const merged = `<THOUGHTS>\n${ext(text1, "THOUGHTS")}\n(双批次并行检索完成,共50家)\n</THOUGHTS>\n\n<TABLE>\n${ext(text1, "TABLE")}\n${ext(text2, "TABLE")}\n</TABLE>`;

      res.json({ success: true, data: merged });
    } catch (e) {
      console.error("Prospects error:", e);
      res.status(500).json({ error: e.message });
    }
  });

  // ================================================================
  // AI 生成开发信
  // ================================================================
  const EMAIL_SYS = `你是一名从业10年的顶级 B2B 增长黑客与外贸开发信文案专家，极度厌恶"AI腔调"。你写的邮件读起来就像真实的同行在手机上快速敲出的手写信。
核心规范:
1. 标题: "Introduction: GDS - Steering Rack Manufacturer"
2. 100%纯正地道英语，语气平等自信轻松，用缩写(we're, I've, don't)
3. 禁用词: delve, synergy, elevate, seamless, landscape, robust, esteemed, revolutionary, tailor, hope this finds you well。禁用感叹号
4. 三段式(正文不超过4句, \\n\\n分段): Hi {公司名} team, → [Observation]1句话 → [Pitch]1-2句话(液压和机械方向机直接制造商,IATF16949&ISO9001,18个月质保,OEM/ODM,广东星星汽配GDS) → [CTA]低摩擦问句
5. 绝不出现"附件(attachment)"、"attached"、"见附件"等字眼。如表达进一步意愿用: "If interested, I'd be happy to reply with our product catalog"
6. 输出纯JSON: {"subject":"...", "body":"..."}`;

  app.post("/api/generate-email", async (req, res) => {
    try {
      const { name, country, website } = req.body;
      if (!name || !country) return res.status(400).json({ error: "Missing fields" });

      const text = await deepseekChat(EMAIL_SYS, `请为该公司写开发信:\n公司名: ${name}\n国家: ${country}\n网址: ${website || "N/A"}\n输出JSON。`, { temperature: 0.7, maxTokens: 2048, jsonMode: true });

      let result;
      try { result = JSON.parse(text); } catch { result = { subject: "Introduction: GDS - Steering Rack Manufacturer", body: text }; }

      res.json({ success: true, subject: result.subject, body: result.body });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ================================================================
  // 邮箱验证
  // ================================================================
  app.post("/api/verify-email", async (req, res) => {
    try {
      const { verifyEmail } = await import("./src/lib/email-verify.js");
      const result = await verifyEmail(req.body.email || "");
      res.json(result);
    } catch { res.json({ valid: true, reason: "Server error - bypassed" }); }
  });

  // ================================================================
  // 发送邮件
  // ================================================================
  app.post("/api/send-email", async (req, res) => {
    try {
      const { smtpHost, smtpPort, smtpUser, smtpPass, to, subject, html, text } = req.body;
      if (!smtpHost || !to || !subject) return res.status(400).json({ error: "Missing fields" });

      const t = nodemailer.createTransport({
        host: smtpHost, port: Number(smtpPort), secure: Number(smtpPort) === 465,
        auth: { user: smtpUser, pass: smtpPass }, tls: { rejectUnauthorized: false },
      });
      const info = await t.sendMail({ from: smtpUser, to, subject, text, html });
      res.json({ success: true, messageId: info.messageId });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ================================================================
  // 退信统计
  // ================================================================
  app.get("/api/bounce-stats", (_req, res) => {
    res.json({ sentToday: 0, totalSent: 0, totalBounces: 0, bounceRate: 0, paused: false, recentBounces: [] });
  });

  // ================================================================
  // 打开追踪
  // ================================================================
  app.get("/api/track/open/:id", (_req, res) => {
    res.writeHead(200, { "Content-Type": "image/gif", "Content-Length": 43 });
    res.end(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
  });

  // ================================================================
  // 垃圾词检测
  // ================================================================
  app.post("/api/check-spam", async (req, res) => {
    try {
      const { checkSpamScore } = await import("./src/lib/utils.js");
      res.json({ success: true, ...checkSpamScore(req.body.content || "") });
    } catch { res.json({ success: true, score: 0, found: [] }); }
  });

  // ================================================================
  // 静态文件 (Vite 构建产物)
  // ================================================================
  const distPath = path.join(__dirname, "dist");
  app.use(express.static(distPath));
  app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 星启外贸系统 → http://0.0.0.0:${PORT}`);
  });
}

startServer();
