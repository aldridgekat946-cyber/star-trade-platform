// App.tsx - 星启外贸系统主入口
// 整合拓客搜索 + 邮件工作台 + 数据追踪 三大面板
import React, { useState, useRef } from "react";
import {
  Search, Mail, BarChart3, Upload, Settings, Play,
  CheckCircle2, XCircle, FileSpreadsheet, Loader2, AlertTriangle, Shield
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import ProspectSearch from "@/components/ProspectSearch";
import DataTracker from "@/components/DataTracker";
import { parseExcelRaw, smartGuessColumns, CompanyData } from "@/lib/excel";
import { checkSpamScore } from "@/lib/utils";

type TabId = "prospect" | "email" | "tracker";

// 共享客户数据类型
interface CustomerRecord {
  id: string;
  source: "search" | "upload" | "manual";
  name: string;
  country: string;
  email: string;
  website?: string;
  emailScore?: number;
  emailWarnings?: string[];
  status: "pending" | "verified" | "generating" | "generated" | "sending" | "sent" | "error" | "bounced";
  subject?: string;
  emailDraft?: string;
  errorMessage?: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("prospect");
  const [customers, setCustomers] = useState<CustomerRecord[]>(() => {
    try {
      const saved = localStorage.getItem("star_customer_pool");
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  // Save to localStorage whenever customers change
  const updateCustomers = (newCustomers: CustomerRecord[]) => {
    setCustomers(newCustomers);
    localStorage.setItem("star_customer_pool", JSON.stringify(newCustomers));
  };

  // File upload state
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawExcel, setRawExcel] = useState<{ headers: string[]; rows: any[] } | null>(null);
  const [mappingConfig, setMappingConfig] = useState({ name: "", country: "", email: "", website: "" });
  const [isMappingOpen, setIsMappingOpen] = useState(false);
  const [isValidating, setIsValidating] = useState(false);

  // SMTP Config
  const [smtpConfig, setSmtpConfig] = useState(() => {
    try {
      const saved = localStorage.getItem("smtpConfig");
      return saved ? JSON.parse(saved) : {
        host: "", port: "465", user: "", pass: "", secure: true,
      };
    } catch { return { host: "", port: "465", user: "", pass: "", secure: true }; }
  });
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  // Signature Config
  const [signatureConfig, setSignatureConfig] = useState(() => {
    try {
      const saved = localStorage.getItem("signatureConfig");
      return saved ? JSON.parse(saved) : {
        enabled: true,
        name: "外贸总监",
        title: "Sales Director",
        companyFull: "广东星星汽配科技有限公司",
        companyEn: "Guangdong Star Auto Parts Technology Co., Ltd",
        phone: "+86 123 4567 8900",
        whatsapp: "+86 123 4567 8900",
        website: "www.star-autoparts.com",
        email: "",
        imageUrl: "",
        imageData: "", // base64 上传的图片
      };
    } catch {
      return {
        enabled: true, name: "外贸总监", title: "Sales Director",
        companyFull: "广东星星汽配科技有限公司", companyEn: "",
        phone: "", whatsapp: "", website: "", email: "", imageUrl: "", imageData: "",
      };
    }
  });
  const [isSignatureOpen, setIsSignatureOpen] = useState(false);
  const signatureFileRef = useRef<HTMLInputElement>(null);

  // 从拓客搜索结果加入邮件队列
  const handleAddToQueue = (contacts: any[]) => {
    const newRecords: CustomerRecord[] = contacts.map((c, i) => ({
      id: `search-${Date.now()}-${i}`,
      source: "search" as const,
      name: c["公司或买家名称 (Company/Buyer Name)"] ||
            c["Company/Buyer Name"] || c["公司名"] || "未知",
      country: c["国家/Country"] || c["Country"] || c["国家"] || "未知",
      email: (c["邮箱/Email"] || c["Email"] || c["邮箱"] || "").replace(/['"`]/g, "").trim(),
      website: c["官网或社交主页 (Website/Social)"] || c["Website/Social"] || "",
      status: "pending" as const,
    })).filter(c => c.email && c.email !== "未公开");

    if (newRecords.length > 0) {
      updateCustomers([...customers, ...newRecords]);
    }
  };

  // File upload handling
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const { headers, rows } = await parseExcelRaw(file);
      if (rows.length === 0 || headers.length === 0) {
        alert("未找到有效数据或无法识别表头！");
        return;
      }
      const guesses = smartGuessColumns(headers, rows);
      setRawExcel({ headers, rows });
      setMappingConfig({ ...guesses, website: "" });
      setIsMappingOpen(true);
    } catch (error) {
      alert("解析文件失败，请确保是有效的 Excel 或 CSV 文件。");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleConfirmMapping = async () => {
    if (!rawExcel) return;
    const { name, country, email, website } = mappingConfig;

    const parsedData: CustomerRecord[] = rawExcel.rows.map((row, index) => ({
      id: `upload-${Date.now()}-${index}`,
      source: "upload" as const,
      name: String(row[name] || "未知公司").trim(),
      country: String(row[country] || "未知").trim(),
      email: String(row[email] || "").replace(/['"`]/g, "").trim(),
      website: website ? String(row[website] || "").trim() : "",
      status: "pending" as const,
    }));

    const validData = parsedData.filter((d) => d.email || d.name !== "未知公司");
    if (validData.length === 0) {
      alert("映射后未匹配到任何有效数据！");
      return;
    }

    setIsValidating(true);
    try {
      // 使用增强的多层验证
      const verifiedData: CustomerRecord[] = [];
      for (const d of validData) {
        if (!d.email) {
          verifiedData.push(d);
          continue;
        }
        try {
          const res = await fetch("/api/verify-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: d.email, smtpCheck: false }),
          });
          const result = await res.json();
          if (result.valid) {
            verifiedData.push({
              ...d,
              emailScore: result.score,
              emailWarnings: result.warnings,
              status: "verified",
            });
          } else {
            console.log(`Email filtered: ${d.email} - ${result.reason}`);
          }
        } catch {
          verifiedData.push(d);
        }
      }

      await new Promise(r => setTimeout(r, 10)); // 确保状态更新

      if (verifiedData.length === 0) {
        alert("所有数据均由于邮箱域名无效被自动过滤。");
      } else if (verifiedData.length < validData.length) {
        alert(`洗箱完成！自动过滤了 ${validData.length - verifiedData.length} 个无效域名邮箱，为您保留 ${verifiedData.length} 个有效邮箱。`);
      }

      updateCustomers([...customers, ...verifiedData]);
      setIsMappingOpen(false);
      setRawExcel(null);
    } catch (error) {
      console.error(error);
      updateCustomers([...customers, ...validData]);
      setIsMappingOpen(false);
      setRawExcel(null);
    } finally {
      setIsValidating(false);
    }
  };

  // Generate emails: 用 functional updater 避免闭包陷阱
  const handleGenerateEmails = async () => {
    // 先拿到当前所有待处理的 ID
    setCustomers(prev => {
      const ids = prev.filter(c => c.status === "pending" || c.status === "verified" || c.status === "error").map(c => c.id);
      // 异步触发逐个生成
      (async () => {
        for (const id of ids) {
          // 标记为 generating
          setCustomers(prev => {
            const next = prev.map(item => item.id === id ? { ...item, status: "generating" as const } : item);
            localStorage.setItem("star_customer_pool", JSON.stringify(next));
            return next;
          });

          // 从最新状态获取该项数据
          let currentItem: CustomerRecord | undefined;
          setCustomers(prev => {
            currentItem = prev.find(item => item.id === id);
            return prev; // 不修改，只读取
          });
          // 等 React 状态更新
          await new Promise(r => setTimeout(r, 50));

          // 重新读一次确保拿到最新
          const raw = localStorage.getItem("star_customer_pool");
          const all: CustomerRecord[] = raw ? JSON.parse(raw) : [];
          const item = all.find(c => c.id === id);
          if (!item) continue;

          try {
            const res = await fetch("/api/generate-email", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: item.name, country: item.country, email: item.email, website: item.website }),
            });
            const result = await res.json();
            if (result.success) {
              const spamRes = await fetch("/api/check-spam", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: result.body }),
              });
              const spamResult = await spamRes.json();

              setCustomers(prev => {
                const next = prev.map(c => c.id === id ? {
                  ...c, subject: result.subject, emailDraft: result.body,
                  status: "generated" as const, spamScore: spamResult.score, spamWords: spamResult.found,
                } : c);
                localStorage.setItem("star_customer_pool", JSON.stringify(next));
                return next;
              });
            }
          } catch (error: any) {
            setCustomers(prev => {
              const next = prev.map(c => c.id === id ? { ...c, status: "error" as const, errorMessage: error.message } : c);
              localStorage.setItem("star_customer_pool", JSON.stringify(next));
              return next;
            });
          }
        }
      })();
      return prev; // 不立即修改状态
    });
  };

  // HTML Signature
  const generateSignatureHTML = () => {
    if (!signatureConfig.enabled) return "";
    const logoImg = signatureConfig.imageData || signatureConfig.imageUrl;
    const companyDisplay = [signatureConfig.companyFull, signatureConfig.companyEn]
      .filter(Boolean).join("<br>");
    return `
      <br><br>
      <table style="border-collapse: collapse; font-family: Arial, 'Microsoft YaHei', sans-serif; font-size: 13px; color: #333; max-width: 480px;">
        <tr>
          ${logoImg ? `<td style="padding-right: 18px; vertical-align: middle; border-right: 1px solid #ddd;">
            <img src="${logoImg}" alt="Logo" style="max-height: 60px; max-width: 140px; display: block;">
          </td>` : ""}
          <td style="padding-left: ${logoImg ? '18px' : '0'}; line-height: 1.8; vertical-align: middle;">
            <strong style="font-size: 14px; color: #1a1a1a;">${signatureConfig.name}</strong><br>
            <span style="color: #888; font-size: 11px;">${signatureConfig.title}</span><br>
            <span style="color: #1a1a1a; font-weight: 600;">${companyDisplay}</span><br>
            ${signatureConfig.phone ? `<span style="color: #555;">📞 ${signatureConfig.phone}</span><br>` : ""}
            ${signatureConfig.whatsapp ? `<span style="color: #555;">💬 WhatsApp: ${signatureConfig.whatsapp}</span><br>` : ""}
            ${signatureConfig.email ? `<span style="color: #555;">✉️ ${signatureConfig.email}</span><br>` : ""}
            ${signatureConfig.website ? `<span style="color: #555;">🌐 <a href="http://${signatureConfig.website}" style="color: #2563eb; text-decoration: none;">${signatureConfig.website}</a></span>` : ""}
          </td>
        </tr>
      </table>
    `;
  };

  // 处理签名图片上传
  const handleSignatureImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      alert("图片大小不能超过 500KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSignatureConfig({ ...signatureConfig, imageData: reader.result as string });
    };
    reader.readAsDataURL(file);
  };

  // Send emails: 用 functional updater 避免闭包陷阱
  const handleSendEmails = async () => {
    if (!smtpConfig.host || !smtpConfig.user || !smtpConfig.pass) {
      alert("请先配置 SMTP 邮箱服务器设置。");
      setIsConfigOpen(true);
      return;
    }

    // 先拿所有待发送的 ID
    setCustomers(prev => {
      const ids = prev.filter(c => c.status === "generated" && c.emailDraft && c.subject).map(c => c.id);
      (async () => {
        for (const id of ids) {
          // 从 localStorage 读最新数据（避免闭包拿不到最新状态）
          const raw = localStorage.getItem("star_customer_pool");
          const all: CustomerRecord[] = raw ? JSON.parse(raw) : [];
          const item = all.find(c => c.id === id);
          if (!item) continue;

          const cleanEmail = item.email.replace(/['"`]/g, "").trim();
          if (!cleanEmail) continue;

          // 标记 sending
          setCustomers(prev => {
            const next = prev.map(c => c.id === id ? { ...c, status: "sending" as const } : c);
            localStorage.setItem("star_customer_pool", JSON.stringify(next));
            return next;
          });

          let finalHtml = (item.emailDraft || "")
            .replace(/\\n/g, "<br/>")
            .replace(/(?:\r\n|\r|\n)/g, "<br/>");
          finalHtml += generateSignatureHTML();

          try {
            const res = await fetch("/api/send-email", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                smtpHost: smtpConfig.host,
                smtpPort: smtpConfig.port,
                smtpUser: smtpConfig.user,
                smtpPass: smtpConfig.pass,
                smtpSecure: smtpConfig.secure,
                to: cleanEmail,
                subject: item.subject,
                html: finalHtml,
                text: (item.emailDraft || "").replace(/\\n/g, "\n") +
                  (signatureConfig.enabled ? `\n\n${signatureConfig.name}\n${signatureConfig.companyFull}` : ""),
              }),
            });

            if (!res.ok) {
              const errData = await res.json();
              throw new Error(errData.error || "发送失败");
            }

            setCustomers(prev => {
              const next = prev.map(c => c.id === id ? { ...c, status: "sent" as const } : c);
              localStorage.setItem("star_customer_pool", JSON.stringify(next));
              return next;
            });
          } catch (error: any) {
            setCustomers(prev => {
              const next = prev.map(c => c.id === id ? { ...c, status: "error" as const, errorMessage: error.message } : c);
              localStorage.setItem("star_customer_pool", JSON.stringify(next));
              return next;
            });
          }
        }
      })();
      return prev;
    });
  };

  // 清除已发送
  const handleClearSent = () => {
    setCustomers(prev => {
      const next = prev.filter(c => c.status !== "sent");
      localStorage.setItem("star_customer_pool", JSON.stringify(next));
      return next;
    });
  };

  // 批量验证邮箱
  const handleVerifyAll = async () => {
    // 从 localStorage 读最新数据
    const raw = localStorage.getItem("star_customer_pool");
    const all: CustomerRecord[] = raw ? JSON.parse(raw) : [];
    const pendingEmails = all
      .filter(c => c.status === "pending" && c.email)
      .map(c => c.email);

    if (pendingEmails.length === 0) {
      alert("没有需要验证的待处理邮箱。");
      return;
    }

    try {
      const res = await fetch("/api/verify-emails-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: pendingEmails, smtpCheck: false }),
      });
      const data = await res.json();

      if (data.success) {
        const results = data.results;
        setCustomers(prev => {
          const next = prev.map(c => {
            const result = results.find((r: any) => r.email === c.email);
            if (result) {
              return {
                ...c,
                emailScore: result.score,
                emailWarnings: result.warnings,
                status: result.valid ? "verified" as const : "error" as const,
              };
            }
            return c;
          });
          localStorage.setItem("star_customer_pool", JSON.stringify(next));
          return next;
        });
        alert(`验证完成：${results.filter((r: any) => r.valid).length} 有效, ${results.filter((r: any) => !r.valid).length} 无效`);
      }
    } catch (error) {
      console.error("Batch verify error:", error);
    }
  };

  // Status badge
  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending": return <Badge variant="secondary">待处理</Badge>;
      case "verified": return <Badge className="bg-green-500 hover:bg-green-600">已验证</Badge>;
      case "generating": return <Badge className="bg-blue-500"><Loader2 className="w-3 h-3 mr-1 animate-spin" /> 生成中</Badge>;
      case "generated": return <Badge className="bg-yellow-500">已生成草稿</Badge>;
      case "sending": return <Badge className="bg-orange-500"><Loader2 className="w-3 h-3 mr-1 animate-spin" /> 发送中</Badge>;
      case "sent": return <Badge className="bg-green-600"><CheckCircle2 className="w-3 h-3 mr-1" /> 已发送</Badge>;
      case "error": return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" /> 错误</Badge>;
      case "bounced": return <Badge className="bg-red-600"><AlertTriangle className="w-3 h-3 mr-1" /> 退信</Badge>;
      default: return null;
    }
  };

  const pendingCount = customers.filter(c => c.status === "pending" || c.status === "verified").length;
  const generatedCount = customers.filter(c => c.status === "generated").length;
  const sentCount = customers.filter(c => c.status === "sent").length;
  const errorCount = customers.filter(c => c.status === "error").length;

  return (
    <div className="flex h-screen bg-[#f8f9fa] font-sans text-[#1a1a1a] overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-[#e5e7eb] flex flex-col shrink-0 z-20 shadow-sm">
        <div className="p-6 border-b border-[#e5e7eb]">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 bg-[#1a1a1a] rounded flex items-center justify-center text-white font-bold">★</div>
            <h1 className="text-lg font-bold text-[#1a1a1a] tracking-tight">星启外贸系统</h1>
          </div>
          <p className="text-[10px] text-slate-400 uppercase font-semibold tracking-widest leading-tight mt-1">
            广东星星汽配<br />一体化拓客·触达平台
          </p>
        </div>

        {/* Tab Navigation */}
        <nav className="flex-1 p-4 space-y-1">
          <div
            onClick={() => setActiveTab("prospect")}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium cursor-pointer transition-colors ${
              activeTab === "prospect" ? "bg-[#1a1a1a] text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Search className="w-4 h-4" /> 拓客搜索
          </div>
          <div
            onClick={() => setActiveTab("email")}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium cursor-pointer transition-colors ${
              activeTab === "email" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Mail className="w-4 h-4" /> 邮件工作台
            {customers.length > 0 && (
              <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                {customers.length}
              </span>
            )}
          </div>
          <div
            onClick={() => setActiveTab("tracker")}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium cursor-pointer transition-colors ${
              activeTab === "tracker" ? "bg-green-600 text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <BarChart3 className="w-4 h-4" /> 数据追踪
          </div>
        </nav>

        {/* 🔴 真实性铁律警示 */}
        <div className="px-4 pb-2">
          <div className="p-3 bg-red-50 rounded-lg border-2 border-red-200 relative">
            <div className="absolute top-0 right-0 bg-red-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-bl">最高优先级</div>
            <p className="text-[10px] font-bold uppercase text-red-600 mb-1">🔴 杜绝AI编造与死链</p>
            <ul className="text-[9px] text-red-700 space-y-0.5 leading-tight">
              <li>• 禁臆测网址 (如 www.公司名.com)</li>
              <li>• 搜索引擎验证官网存活</li>
              <li>• 死链/空壳/占位秒弃</li>
              <li>• 强制替补至50家真实数据</li>
            </ul>
          </div>
        </div>

        {/* SMTP Config & Signature in sidebar */}
        <div className="p-4 border-t border-[#e5e7eb] bg-slate-50/50 mt-auto space-y-3">
          <div>
            <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">发件邮箱配置</label>
            <div className="p-3 bg-white rounded-lg border border-[#e5e7eb] shadow-sm">
              <div className="text-xs font-medium text-slate-700 mb-2 truncate">
                {smtpConfig.host || "暂未配置"}
              </div>
              <div className="w-full bg-slate-200 h-1 rounded overflow-hidden">
                <div className={`h-1 rounded ${smtpConfig.host ? "w-full bg-green-500" : "w-0"}`}></div>
              </div>
              <div className="flex justify-between mt-2">
                <span className={`text-[10px] ${smtpConfig.host ? "text-green-600" : "text-slate-400"}`}>
                  ● {smtpConfig.host ? "已连接" : "未连接"}
                </span>
                <span className="text-[10px] text-slate-400">端口: {smtpConfig.port || "N/A"}</span>
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <Dialog open={isConfigOpen} onOpenChange={setIsConfigOpen}>
              <DialogTrigger className="flex-1 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-50">
                <Settings className="w-3 h-3 inline mr-1" /> SMTP
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>邮箱服务器设置</DialogTitle>
                  <DialogDescription>配置企业邮箱 SMTP 参数</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="host" className="text-right">主机</Label>
                    <Input id="host" value={smtpConfig.host} onChange={(e) => setSmtpConfig({ ...smtpConfig, host: e.target.value })} placeholder="smtp.exmail.qq.com" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="port" className="text-right">端口</Label>
                    <Input id="port" value={smtpConfig.port} onChange={(e) => setSmtpConfig({ ...smtpConfig, port: e.target.value })} placeholder="465" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="user" className="text-right">账号</Label>
                    <Input id="user" value={smtpConfig.user} onChange={(e) => setSmtpConfig({ ...smtpConfig, user: e.target.value })} placeholder="you@company.com" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="pass" className="text-right">授权码</Label>
                    <Input id="pass" type="password" value={smtpConfig.pass} onChange={(e) => setSmtpConfig({ ...smtpConfig, pass: e.target.value })} className="col-span-3" />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={() => {
                    localStorage.setItem("smtpConfig", JSON.stringify(smtpConfig));
                    setIsConfigOpen(false);
                  }}>保存设置</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Dialog open={isSignatureOpen} onOpenChange={setIsSignatureOpen}>
              <DialogTrigger className="flex-1 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-50">
                签名
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>企业签名档设置</DialogTitle>
                  <DialogDescription>配置邮件末尾的图文签名档</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="enableSig" checked={signatureConfig.enabled} onChange={(e) => setSignatureConfig({ ...signatureConfig, enabled: e.target.checked })} className="rounded" />
                    <label htmlFor="enableSig" className="text-sm font-bold">在邮件末尾附加签名档</label>
                  </div>

                  {/* 图片上传 */}
                  <div className="space-y-1.5">
                    <Label className="font-bold">🖼️ 公司 Logo</Label>
                    <div className="flex items-center gap-3">
                      {(signatureConfig.imageData || signatureConfig.imageUrl) && (
                        <img src={signatureConfig.imageData || signatureConfig.imageUrl} alt="Logo preview" className="h-12 max-w-[100px] object-contain border rounded p-1" />
                      )}
                      <div className="flex-1 space-y-2">
                        <input
                          type="file"
                          accept="image/*"
                          ref={signatureFileRef}
                          className="hidden"
                          onChange={handleSignatureImageUpload}
                        />
                        <Button variant="outline" size="sm" type="button" onClick={() => signatureFileRef.current?.click()} className="w-full text-xs">
                          上传本地图片
                        </Button>
                        <Input
                          value={signatureConfig.imageUrl}
                          onChange={(e) => setSignatureConfig({ ...signatureConfig, imageUrl: e.target.value })}
                          placeholder="或粘贴图片 URL（二选一）"
                          className="text-xs h-8"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400">支持 JPG/PNG，建议不超过 500KB。上传后自动转 base64 存储。</p>
                  </div>

                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">发件人</Label>
                    <Input value={signatureConfig.name} onChange={(e) => setSignatureConfig({ ...signatureConfig, name: e.target.value })} placeholder="张三" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">职位</Label>
                    <Input value={signatureConfig.title} onChange={(e) => setSignatureConfig({ ...signatureConfig, title: e.target.value })} placeholder="Sales Director" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">公司（中）</Label>
                    <Input value={signatureConfig.companyFull} onChange={(e) => setSignatureConfig({ ...signatureConfig, companyFull: e.target.value })} placeholder="广东星星汽配科技有限公司" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">公司（英）</Label>
                    <Input value={signatureConfig.companyEn} onChange={(e) => setSignatureConfig({ ...signatureConfig, companyEn: e.target.value })} placeholder="Guangdong Star Auto Parts..." className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">电话</Label>
                    <Input value={signatureConfig.phone} onChange={(e) => setSignatureConfig({ ...signatureConfig, phone: e.target.value })} placeholder="+86 123 4567 8900" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">WhatsApp</Label>
                    <Input value={signatureConfig.whatsapp} onChange={(e) => setSignatureConfig({ ...signatureConfig, whatsapp: e.target.value })} placeholder="+86 123 4567 8900" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">邮箱</Label>
                    <Input value={signatureConfig.email || ""} onChange={(e) => setSignatureConfig({ ...signatureConfig, email: e.target.value })} placeholder="you@star-autoparts.com" className="col-span-3" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">网址</Label>
                    <Input value={signatureConfig.website} onChange={(e) => setSignatureConfig({ ...signatureConfig, website: e.target.value })} placeholder="www.star-autoparts.com" className="col-span-3" />
                  </div>

                  {/* 签名档实时预览 */}
                  {signatureConfig.enabled && (
                    <div className="mt-2 p-4 bg-slate-50 rounded-lg border text-xs">
                      <p className="text-[10px] font-bold text-slate-400 uppercase mb-2">签名档预览</p>
                      <div dangerouslySetInnerHTML={{ __html: generateSignatureHTML() }} />
                    </div>
                  )}
                </div>
                <DialogFooter>
                  <Button onClick={() => {
                    localStorage.setItem("signatureConfig", JSON.stringify(signatureConfig));
                    setIsSignatureOpen(false);
                  }}>保存签名</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header Bar */}
        <header className="h-14 bg-white border-b border-[#e5e7eb] flex items-center justify-between px-6 shrink-0 shadow-sm z-10">
          <div className="flex items-center gap-4">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {activeTab === "prospect" && "🌍 全球拓客搜索"}
              {activeTab === "email" && "📧 邮件工作台"}
              {activeTab === "tracker" && "📊 数据追踪中心"}
            </span>
          </div>
          <div className="flex gap-3 items-center">
            {activeTab === "email" && customers.length > 0 && (
              <>
                <span className="text-[10px] text-slate-400">
                  待处理: {pendingCount} | 已生成: {generatedCount} | 已发: {sentCount} | 错误: {errorCount}
                </span>
                <Button size="sm" variant="outline" onClick={handleVerifyAll} disabled={pendingCount === 0}>
                  <Shield className="w-3 h-3 mr-1" /> 批量验证
                </Button>
                <Button size="sm" onClick={handleGenerateEmails} disabled={pendingCount === 0}>
                  第一步：AI 生成开发信
                </Button>
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={handleSendEmails} disabled={generatedCount === 0}>
                  第二步：发送邮件
                </Button>
                <Button size="sm" variant="ghost" onClick={handleClearSent} disabled={sentCount === 0}>
                  清除已发送
                </Button>
              </>
            )}
          </div>
        </header>

        {/* Tab Content */}
        {activeTab === "prospect" && (
          <ProspectSearch onAddToQueue={handleAddToQueue} />
        )}

        {activeTab === "email" && (
          <div className="flex-1 overflow-hidden p-6">
            <div className="h-full bg-white border border-[#e5e7eb] rounded-xl shadow-sm flex flex-col overflow-hidden">
              {!customers.length ? (
                <div className="flex-1 flex flex-col items-center justify-center p-12 text-center bg-slate-50/50">
                  <div className="w-16 h-16 bg-white border border-[#e5e7eb] rounded-2xl flex items-center justify-center mb-6 shadow-sm">
                    <span className="text-2xl">📁</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-800 mb-2">暂无客户数据</h3>
                  <p className="text-sm text-slate-500 max-w-sm mb-8">
                    使用 <strong className="text-slate-700">拓客搜索</strong> 面板搜索目标客户并加入队列，
                    或直接上传包含客户信息的 Excel/CSV 文件。
                  </p>
                  <div className="flex gap-3">
                    <Input
                      type="file"
                      accept=".csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
                      className="hidden"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                    />
                    <Button onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
                      {isUploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
                      {isUploading ? "解析中..." : "上传 Excel/CSV"}
                    </Button>
                    <Button variant="outline" onClick={() => setActiveTab("prospect")}>
                      <Search className="w-4 h-4 mr-2" />
                      前往拓客搜索
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="p-4 bg-slate-50 border-b border-[#e5e7eb] flex justify-between items-center shrink-0">
                    <h3 className="text-sm font-bold text-slate-700">目标客户队列</h3>
                    <div className="flex items-center gap-3">
                      <Input
                        type="file"
                        accept=".csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
                        className="hidden"
                        ref={fileInputRef}
                        onChange={handleFileUpload}
                      />
                      <span
                        className="text-xs text-blue-500 cursor-pointer font-bold hover:text-blue-600"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {isUploading ? "加载中..." : "+ 导入更多"}
                      </span>
                      <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-[10px] font-bold rounded">
                        {customers.length} 家公司
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 overflow-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white shadow-sm z-10">
                        <tr className="text-[11px] font-bold text-slate-400 border-b border-[#e5e7eb] uppercase tracking-wider">
                          <th className="px-6 py-4">公司/买家名称</th>
                          <th className="px-6 py-4">国家 & 邮箱</th>
                          <th className="px-6 py-4">邮箱分数</th>
                          <th className="px-6 py-4">状态</th>
                          <th className="px-6 py-4 text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody className="text-xs text-slate-600">
                        {customers.map((row) => (
                          <tr key={row.id} className="border-b border-slate-50 hover:bg-slate-50/80">
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded bg-slate-100 flex items-center justify-center text-[10px] font-bold text-slate-400">
                                  {row.name.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="font-semibold text-slate-800">{row.name}</div>
                                  {row.website && <div className="text-[10px] text-blue-400 truncate max-w-[200px]">{row.website}</div>}
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="font-medium text-slate-700">{row.country}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5 font-mono">{row.email}</div>
                            </td>
                            <td className="px-6 py-4">
                              {row.emailScore != null ? (
                                <div className="flex items-center gap-1">
                                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                                    row.emailScore >= 90 ? "bg-green-100 text-green-700" :
                                    row.emailScore >= 70 ? "bg-yellow-100 text-yellow-700" :
                                    "bg-red-100 text-red-700"
                                  }`}>
                                    {row.emailScore}
                                  </div>
                                  {row.emailWarnings && row.emailWarnings.length > 0 && (
                                    <span className="text-[10px] text-red-500" title={row.emailWarnings.join(", ")}>
                                      ⚠
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                            <td className="px-6 py-4">{getStatusBadge(row.status)}</td>
                            <td className="px-6 py-4 text-right">
                              <Dialog>
                                <DialogTrigger disabled={!row.emailDraft} className="text-[11px] font-bold text-blue-600 hover:text-blue-700 uppercase tracking-wider disabled:opacity-30">
                                  预览
                                </DialogTrigger>
                                <DialogContent className="max-w-2xl">
                                  <DialogHeader>
                                    <DialogTitle className="text-sm">邮件预览：发往 {row.country}</DialogTitle>
                                  </DialogHeader>
                                  <div className="bg-slate-50 p-6 rounded-xl border text-xs text-slate-600">
                                    <p className="font-bold text-slate-800 mb-4 pb-4 border-b">标题：{row.subject}</p>
                                    <div
                                      className="font-medium mb-6"
                                      dangerouslySetInnerHTML={{
                                        __html: row.emailDraft?.replace(/\\n/g, "<br/>").replace(/(?:\r\n|\r|\n)/g, "<br/>") || "",
                                      }}
                                    />
                                    {signatureConfig.enabled && (
                                      <div dangerouslySetInnerHTML={{ __html: generateSignatureHTML() }} />
                                    )}
                                  </div>
                                  {(row as any).spamScore > 0 && (
                                    <div className="bg-yellow-50 border border-yellow-200 p-3 rounded text-xs text-yellow-700 mt-2">
                                      <AlertTriangle className="w-3 h-3 inline mr-1" />
                                      垃圾词警告 ({(row as any).spamScore}个): {(row as any).spamWords?.join(", ")}
                                    </div>
                                  )}
                                </DialogContent>
                              </Dialog>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === "tracker" && <DataTracker />}
      </main>

      {/* Column Mapping Dialog */}
      <Dialog open={isMappingOpen} onOpenChange={(open) => { setIsMappingOpen(open); if (!open) setRawExcel(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>智能数据列匹配</DialogTitle>
            <DialogDescription>系统已对上传的表格进行智能分析，请确认列对应关系。</DialogDescription>
          </DialogHeader>
          {rawExcel && (
            <div className="grid gap-5 py-4">
              <div className="space-y-1.5">
                <Label className="font-bold">🏢 公司名称</Label>
                <select
                  value={mappingConfig.name}
                  onChange={(e) => setMappingConfig({ ...mappingConfig, name: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">-- 请选择 --</option>
                  {rawExcel.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="font-bold">🌍 国家地区</Label>
                <select
                  value={mappingConfig.country}
                  onChange={(e) => setMappingConfig({ ...mappingConfig, country: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">-- 请选择 --</option>
                  {rawExcel.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="font-bold">📧 邮箱</Label>
                <select
                  value={mappingConfig.email}
                  onChange={(e) => setMappingConfig({ ...mappingConfig, email: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">-- 请选择 --</option>
                  {rawExcel.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsMappingOpen(false)} disabled={isValidating}>取消</Button>
            <Button onClick={handleConfirmMapping} disabled={isValidating}>
              {isValidating ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> 验证中...</> : "确认导入"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
