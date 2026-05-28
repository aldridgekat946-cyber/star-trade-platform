// ================================================================
// 星启外贸系统 - 本地开发服务器
// 使用 DeepSeek API，Netlify Functions 用于生产环境
// ================================================================

import express from "express";
import { createServer as createViteServer } from "vite";
import cors from "cors";
import nodemailer from "nodemailer";
import path from "path";
import { verifyEmail } from "./src/lib/email-verify.js";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // ================================================================
  // 拓客搜索 API (DeepSeek)
  // ================================================================
  app.post("/api/prospects", async (req, res) => {
    try {
      const { countryOrRegion, excludedCompanies, targetMode } = req.body;
      if (!countryOrRegion) {
        return res.status(400).json({ error: "Missing countryOrRegion" });
      }

      const { generateProspects } = await import("./src/lib/deepseek.js");
      const result = await generateProspects(
        countryOrRegion,
        excludedCompanies || [],
        targetMode || "mixed"
      );
      res.json({ success: true, data: result });
    } catch (error: any) {
      console.error("Prospect search error:", error);
      res.status(500).json({ error: error.message || "Failed to generate prospects" });
    }
  });

  // ================================================================
  // AI 生成开发信 API (DeepSeek)
  // ================================================================
  app.post("/api/generate-email", async (req, res) => {
    try {
      const { name, country, email, website } = req.body;
      if (!name || !country || !email) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const { generateOutreachEmail } = await import("./src/lib/deepseek.js");
      const result = await generateOutreachEmail({ name, country, email, website });
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error("Email generation error:", error);
      res.status(500).json({ error: error.message || "Failed to generate email" });
    }
  });

  // ================================================================
  // 多层邮箱验证 API
  // ================================================================
  app.post("/api/verify-email", async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ error: "Missing email" });
      const result = await verifyEmail(email);
      res.json(result);
    } catch {
      res.json({ valid: true, reason: "Server error - bypassed" });
    }
  });

  // ================================================================
  // SMTP 发送邮件 API
  // ================================================================
  app.post("/api/send-email", async (req, res) => {
    try {
      const { smtpHost, smtpPort, smtpUser, smtpPass, smtpSecure, to, subject, html, text } = req.body;
      if (!smtpHost || !smtpPort || !smtpUser || !to || !subject) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(smtpPort),
        secure: Number(smtpPort) === 465,
        auth: { user: smtpUser, pass: smtpPass },
        tls: { rejectUnauthorized: false },
      });

      const info = await transporter.sendMail({
        from: smtpUser, to, subject, text, html,
      });

      res.json({ success: true, messageId: info.messageId });
    } catch (error: any) {
      console.error("Send email error:", error);
      res.status(500).json({ error: error.message || "Failed to send email" });
    }
  });

  // ================================================================
  // 退信统计 API (本地开发版 - 简易)
  // ================================================================
  app.get("/api/bounce-stats", (_req, res) => {
    res.json({
      sentThisHour: 0, sentToday: 0, totalSent: 0,
      totalBounces: 0, consecutiveBounces: 0, bounceRate: 0,
      paused: false, pauseReason: "", recentBounces: [],
    });
  });

  app.post("/api/bounce-stats", (_req, res) => {
    res.json({ success: true, message: "Resumed" });
  });

  // ================================================================
  // 邮件打开追踪
  // ================================================================
  app.get("/api/track/open/:trackId", (req, res) => {
    console.log(`[Open Track] ${req.params.trackId} at ${new Date().toISOString()}`);
    const pixel = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
    res.writeHead(200, { "Content-Type": "image/gif", "Content-Length": pixel.length });
    res.end(pixel);
  });

  // ================================================================
  // 垃圾词检测 API
  // ================================================================
  app.post("/api/check-spam", async (req, res) => {
    const { content } = req.body;
    if (!content) return res.status(400).json({ error: "Missing content" });
    try {
      const { checkSpamScore } = await import("./src/lib/utils.js");
      res.json({ success: true, ...checkSpamScore(content) });
    } catch {
      res.json({ success: true, score: 0, found: [] });
    }
  });

  // ================================================================
  // Vite 中间件 (本地开发)
  // ================================================================
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🌟 星启外贸系统 (DeepSeek) → http://localhost:${PORT}`);
    console.log(`   API: /api/prospects | /api/generate-email | /api/verify-email | /api/send-email`);
  });
}

startServer();
