import * as XLSX from "xlsx";

export interface CompanyData {
  id: string;
  name: string;
  country: string;
  email: string;
  subject?: string;
  emailDraft?: string;
  status: "pending" | "generating" | "generated" | "sending" | "sent" | "error";
  errorMessage?: string;
}

export interface RawExcelResult {
  headers: string[];
  rows: any[];
}

export async function parseExcelRaw(file: File): Promise<RawExcelResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: "array" });

        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        const json = XLSX.utils.sheet_to_json<any>(worksheet, { defval: "" });

        let headers: string[] = [];
        if (json.length > 0) {
          const headerSet = new Set<string>();
          json.forEach((row) => {
            Object.keys(row).forEach((k) => {
              if (!k.toString().startsWith("__EMPTY")) {
                headerSet.add(k);
              }
            });
          });
          headers = Array.from(headerSet);
        }

        resolve({ headers, rows: json });
      } catch (error) {
        reject(error);
      }
    };

    reader.onerror = (error) => {
      reject(error);
    };

    reader.readAsArrayBuffer(file);
  });
}

export function smartGuessColumns(headers: string[], rows: any[]) {
  let bestName = "",
    bestCountry = "",
    bestEmail = "";

  // 1. First Pass: Header name heuristics
  headers.forEach((h) => {
    const hl = h.toLowerCase().replace(/[\s_.-]+/g, "");
    if (/(company|name|organization|公司|企业|客户|买家|buyer)/i.test(hl)) {
      if (!bestName) bestName = h;
    }
    if (/(country|region|nation|location|国家|地区|区域|地址|address)/i.test(hl)) {
      if (!bestCountry) bestCountry = h;
    }
    if (/(email|mail|邮箱|e-mail)/i.test(hl)) {
      if (!bestEmail) bestEmail = h;
    }
  });

  // 2. Second Pass: Data-based inspection for high confidence (especially Emails)
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const sampleRows = rows.slice(0, 30); // check first 30 rows

  let emailScores: Record<string, number> = {};

  sampleRows.forEach((row) => {
    headers.forEach((h) => {
      const val = String(row[h] || "").trim();
      if (val && emailRegex.test(val)) {
        emailScores[h] = (emailScores[h] || 0) + 1;
      }
    });
  });

  // If a column clearly contains lots of emails, override header guess
  const topEmailCol = Object.entries(emailScores).sort((a, b) => b[1] - a[1])[0];
  if (topEmailCol && topEmailCol[1] > 0) {
    bestEmail = topEmailCol[0];
  }

  // Fallback to first few columns if entirely unmatched
  return {
    name: bestName || (headers.length > 0 ? headers[0] : ""),
    country: bestCountry || (headers.length > 1 ? headers[1] : ""),
    email: bestEmail || (headers.length > 2 ? headers[2] : ""),
  };
}
