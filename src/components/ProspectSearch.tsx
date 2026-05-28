// ProspectSearch.tsx - 拓客搜索面板 (从 XXQP App.tsx 提取)
import { Loader2, Search, MapPin, Download, ArrowRight } from "lucide-react";
import { FormEvent, useState, useEffect } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { motion, AnimatePresence } from "motion/react";

const HISTORY_KEY = "star_auto_prospects_history";
const TWO_MONTHS_MS = 60 * 24 * 60 * 60 * 1000;

function getHistory() {
  try {
    const data = localStorage.getItem(HISTORY_KEY);
    if (!data) return [];
    const parsed = JSON.parse(data);
    const now = Date.now();
    return parsed.filter((item: any) => now - item.timestamp < TWO_MONTHS_MS);
  } catch {
    return [];
  }
}

function saveToHistory(newCompanies: string[]) {
  const history = getHistory();
  const now = Date.now();
  const existingNames = new Set(history.map((h: any) => h.name.toLowerCase()));
  const toAdd = newCompanies
    .filter((c) => !existingNames.has(c.toLowerCase()))
    .map((c) => ({ name: c, timestamp: now }));
  localStorage.setItem(HISTORY_KEY, JSON.stringify([...history, ...toAdd]));
}

function parseCompaniesFromMarkdown(markdown: string): string[] {
  const lines = markdown.split("\n");
  const companies: string[] = [];
  let isTable = false;
  let companyIdx = -1;

  for (const line of lines) {
    if (line.trim().startsWith("|")) {
      if (!isTable && !line.includes("---")) {
        const cols = line.split("|").map((c) => c.trim().toLowerCase());
        const idx = cols.findIndex(
          (c) =>
            c.includes("company") ||
            c.includes("公司名") ||
            c.includes("买家") ||
            c.includes("buyer")
        );
        if (idx !== -1) companyIdx = idx;
        continue;
      }
      if (line.includes("---")) {
        isTable = true;
        continue;
      }
      if (isTable && companyIdx !== -1) {
        const cols = line.split("|").map((c) => c.trim());
        if (cols.length > companyIdx) {
          const companyName = cols[companyIdx];
          const cleanName = companyName
            .replace(/\*+|_+|#+|\[([^\]]+)\]\([^)]+\)/g, "$1")
            .trim();
          if (cleanName && cleanName !== "未公开" && !companies.includes(cleanName)) {
            companies.push(cleanName);
          }
        }
      }
    }
  }
  return companies;
}

// 解析 markdown 表格为结构化数据，用于加入邮件队列
function parseTableToContacts(markdown: string): any[] {
  const lines = markdown.split("\n");
  const contacts: any[] = [];
  let headers: string[] = [];
  let inTable = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;

    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());

    if (trimmed.includes("---")) continue;

    if (
      !inTable &&
      cells.some((c) =>
        c.toLowerCase().includes("company") || c.toLowerCase().includes("email") || c.includes("公司")
      )
    ) {
      headers = cells;
      inTable = true;
      continue;
    }

    if (inTable && headers.length > 0 && cells.length >= headers.length) {
      const row: any = {};
      headers.forEach((h, i) => {
        row[h] = cells[i] || "";
      });
      contacts.push(row);
    }
  }
  return contacts;
}

interface ProspectSearchProps {
  onAddToQueue: (contacts: any[]) => void;
}

export default function ProspectSearch({ onAddToQueue }: ProspectSearchProps) {
  const [query, setQuery] = useState("");
  const [targetMode, setTargetMode] = useState<"enterprise" | "individual" | "mixed">("mixed");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState("");
  const [thoughts, setThoughts] = useState("");
  const [error, setError] = useState("");
  const [historyCount, setHistoryCount] = useState(0);

  useEffect(() => {
    setHistoryCount(getHistory().length);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setResult("");
    setThoughts("");
    setError("");

    try {
      const history = getHistory();
      const excludedNames = history.map((h: any) => h.name);

      const res = await fetch("/api/prospects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          countryOrRegion: query,
          excludedCompanies: excludedNames,
          targetMode,
        }),
      });

      if (!res.ok) {
        let errMsg = `请求失败(${res.status})`;
        try { const d = await res.json(); errMsg = d.error || errMsg; } catch {}
        throw new Error(errMsg);
      }

      const data = await res.json().catch(() => { throw new Error("服务器响应异常，请重试"); });
      if (data.success && data.data) {
        let cleanRes = data.data
          .replace(/<\/?thoughts>/gi, "\n")
          .replace(/<\/?table>/gi, "\n")
          .trim();

        const linesList = cleanRes.split("\n");
        let tableHeaderIdx = -1;

        for (let i = 0; i < linesList.length; i++) {
          const currentLine = linesList[i].trim();
          if (currentLine.startsWith("|")) {
            if (currentLine.includes("---")) {
              if (i > 0 && linesList[i - 1].trim().startsWith("|")) {
                tableHeaderIdx = i - 1;
                break;
              }
            } else if (
              i < linesList.length - 1 &&
              linesList[i + 1].trim().startsWith("|") &&
              linesList[i + 1].includes("---")
            ) {
              tableHeaderIdx = i;
              break;
            }
          }
        }

        let parsedThoughts = "";
        let parsedTable = "";

        if (tableHeaderIdx !== -1) {
          parsedThoughts = linesList.slice(0, tableHeaderIdx).join("\n").trim();
          parsedTable = linesList.slice(tableHeaderIdx).join("\n").trim();
        } else {
          const firstPipeIdx = linesList.findIndex((l) => l.trim().startsWith("|"));
          if (firstPipeIdx !== -1) {
            parsedThoughts = linesList.slice(0, firstPipeIdx).join("\n").trim();
            parsedTable = linesList.slice(firstPipeIdx).join("\n").trim();
          } else {
            parsedTable = cleanRes;
          }
        }

        parsedThoughts = parsedThoughts.replace(/<\/?(thoughts|table)>/gi, "").trim();
        parsedTable = parsedTable.replace(/<\/?(thoughts|table)>/gi, "").trim();

        setThoughts(parsedThoughts);
        setResult(parsedTable);

        const newCompanies = parseCompaniesFromMarkdown(parsedTable);
        if (newCompanies.length > 0) {
          saveToHistory(newCompanies);
          setHistoryCount(getHistory().length);
        }
      } else {
        setError("未能获取到有效数据，请重试。");
      }
    } catch (err: any) {
      setError(err.message || "发生错误，请重试。");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!result) return;
    const lines = result.split("\n");
    const csvLines: string[] = [];
    for (const line of lines) {
      if (line.trim().startsWith("|")) {
        if (line.includes("---")) continue;
        const cells = line
          .split("|")
          .filter((_, i, arr) => i !== 0 && i !== arr.length - 1)
          .map((cell) => cell.trim())
          .map((cell) => `"${cell.replace(/"/g, '""')}"`);
        csvLines.push(cells.join(","));
      }
    }
    if (csvLines.length === 0) csvLines.push(`"${result.replace(/"/g, '""')}"`);
    const blob = new Blob(["﻿" + csvLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `星启_拓客数据_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleAddToEmailQueue = () => {
    if (!result) return;
    const contacts = parseTableToContacts(result);
    if (contacts.length > 0) {
      onAddToQueue(contacts);
      alert(`已将 ${contacts.length} 个联系人加入邮件队列！切换到"邮件工作台"进行发送。`);
    }
  };

  return (
    <div className="flex-1 p-4 md:p-8 flex flex-col overflow-hidden relative">
      <div className="mb-6 shrink-0">
        <div className="flex justify-between items-end mb-4">
          <h2 className="text-2xl font-light tracking-tight">
            情报洞察：<span className="font-bold">全球目标市场开拓</span>
          </h2>
          <div className="hidden md:block text-[11px] font-mono bg-[#e5e7eb] px-2 py-1 rounded">
            执行数据搜索引擎
          </div>
        </div>
        <div className="h-[1px] w-full bg-gradient-to-r from-[#1a1a1a] to-transparent mb-6"></div>

        <form onSubmit={handleSubmit} className="flex gap-4 mb-2 flex-wrap">
          <div className="relative flex-[2] min-w-[200px]">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <MapPin className="h-4 w-4 text-gray-400" />
            </div>
            <input
              type="text"
              className="w-full pl-10 pr-4 py-3 bg-white border border-[#e5e7eb] rounded-md text-sm text-[#1a1a1a] focus:outline-none focus:ring-1 focus:ring-[#1a1a1a] focus:border-[#1a1a1a] transition-colors shadow-sm"
              placeholder="输入目标国家或地区 (例如: 巴西, 中东...)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={loading}
              autoFocus
            />
          </div>

          <div className="flex-1 min-w-[140px]">
            <select
              value={targetMode}
              onChange={(e) => setTargetMode(e.target.value as any)}
              disabled={loading}
              className="w-full px-3 py-3 bg-white border border-[#e5e7eb] rounded-md text-sm text-[#1a1a1a] focus:outline-none focus:ring-1 focus:ring-[#1a1a1a] focus:border-[#1a1a1a] transition-colors shadow-sm cursor-pointer"
            >
              <option value="mixed">⚙️ 混合穿透模式 (企业+个体)</option>
              <option value="enterprise">🏢 正规公司模式 (B2B企业)</option>
              <option value="individual">👤 个体户模式 (海外倒爷大户)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="bg-[#1a1a1a] text-white px-6 py-3 text-[11px] font-bold uppercase rounded-sm hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center transition-colors shrink-0 whitespace-nowrap"
          >
            {loading ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> 数据检索中...</>
            ) : (
              <><Search className="w-4 h-4 mr-2" /> 生成新拓客清单</>
            )}
          </button>
        </form>
        <div className="text-[10px] text-gray-500 max-w-2xl px-1">
          * 正规公司模式挖掘稳定B2B进口商；个体户模式仅检索留有真实邮箱的海外社群个体倒爷/大买家
        </div>
      </div>

      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
        <div className="flex-1 overflow-y-auto relative outline-none flex flex-col gap-6">
          <AnimatePresence mode="wait">
            {!loading && !result && !error && (
              <motion.div
                key="idle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 flex flex-col justify-center items-center text-gray-400 font-mono text-sm border border-[#e5e7eb] bg-white rounded-lg"
              >
                <p>系统空闲中 // 请在上方输入目标市场进行情报搜集</p>
              </motion.div>
            )}

            {loading && (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-white/80 backdrop-blur-sm z-10 flex flex-col items-center justify-center font-mono text-[#1a1a1a] border border-[#e5e7eb] rounded-lg"
              >
                <Loader2 className="w-8 h-8 mb-4 animate-spin text-gray-400" />
                <p className="text-xs uppercase tracking-widest font-bold">注入排重数据与检索策略...</p>
                <p className="text-[10px] text-gray-500 mt-2">
                  智能穿透：挖掘50个目标买家 ({targetMode === "mixed" ? "企业与个体大户混合" : targetMode === "enterprise" ? "纯正规企业" : "纯个体户-仅限留有邮箱者"})
                </p>
              </motion.div>
            )}

            {error && (
              <motion.div
                key="error"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="p-6 border border-[#e5e7eb] bg-white rounded-lg"
              >
                <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-md text-sm font-mono flex items-start">
                  <span className="mr-3 mt-0.5 font-bold">错误：</span>
                  <div>{error}</div>
                </div>
              </motion.div>
            )}

            {thoughts && !loading && (
              <motion.div
                key="thoughts"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full shrink-0 bg-[#fafafa] border border-[#e5e7eb] rounded-lg shadow-sm"
              >
                <div className="p-3 border-b border-[#e5e7eb] bg-white rounded-t-lg">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                    执行思考流 (Execution Log)
                  </span>
                </div>
                <div className="markdown-body prose prose-sm max-w-none p-4 md:p-6 text-[12px] text-slate-700">
                  <Markdown>{thoughts}</Markdown>
                </div>
              </motion.div>
            )}

            {result && !loading && (
              <motion.div
                key="result"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full bg-white border border-[#e5e7eb] rounded-lg shadow-sm overflow-hidden flex flex-col shrink-0 mb-8"
              >
                <div
                  className="markdown-body prose prose-sm max-w-none
                  prose-table:w-full prose-table:text-left prose-table:border-collapse prose-table:m-0
                  prose-thead:bg-[#fafafa] prose-thead:border-b prose-thead:border-[#e5e7eb]
                  prose-th:p-4 prose-th:text-[11px] prose-th:font-bold prose-th:uppercase prose-th:tracking-wider prose-th:text-[#1a1a1a]
                  prose-tbody:divide-y prose-tbody:divide-[#e5e7eb] prose-tbody:font-mono prose-tbody:text-[12px]
                  prose-td:p-4 prose-td:text-[#1a1a1a] prose-td:align-top
                  prose-tr:hover:bg-blue-50/30 prose-tr:transition-colors
                "
                >
                  <Markdown remarkPlugins={[remarkGfm]}>{result}</Markdown>
                </div>

                <div className="shrink-0 border-t border-[#e5e7eb] p-4 bg-[#fcfcfc] flex items-center justify-between">
                  <div className="flex gap-4">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-500"></div>
                      <span className="text-[10px] font-bold uppercase text-gray-500">数据状态：全新线索入库</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleAddToEmailQueue}
                      className="bg-blue-600 text-white px-4 py-2 text-[10px] font-bold uppercase rounded-sm hover:bg-blue-700 transition-colors flex items-center shadow-sm"
                    >
                      <ArrowRight className="w-3 h-3 mr-2" />
                      加入邮件队列
                    </button>
                    <button
                      onClick={handleExport}
                      className="bg-[#1a1a1a] text-white px-4 py-2 text-[10px] font-bold uppercase rounded-sm hover:bg-gray-800 transition-colors flex items-center shadow-sm"
                    >
                      <Download className="w-3 h-3 mr-2" />
                      导出 CSV
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
