// ============================================================
// 多层邮箱验证模块 - 解决退信率高的问题
// ============================================================

import dns from "dns/promises";
import net from "net";

export interface EmailVerifyResult {
  email: string;
  valid: boolean;
  score: number; // 0-100, higher = more likely valid
  checks: {
    syntax: boolean;
    mxRecords: boolean;
    disposable: boolean; // true = is disposable (bad)
    roleBased: boolean; // true = is role-based (warning)
    smtpHandshake?: boolean; // optional SMTP check
  };
  warnings: string[];
  reason?: string;
}

// 一次性邮箱域名黑名单
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "tempmail.com", "10minutemail.com",
  "yopmail.com", "throwaway.email", "sharklasers.com", "trashmail.com",
  "temp-mail.org", "fakeinbox.com", "tempemail.co", "dispostable.com",
  "maildrop.cc", "getnada.com", "spamgourmet.com", "mailexpire.com",
  "tempmail.net", "tmpmail.org", "mytemp.email", "emailondeck.com",
  "guerrillamail.info", "guerrillamail.biz", "guerrillamail.org",
  "guerrillamail.net", "guerrillamail.de", "sharklasers.com",
  "grr.la", "spam4.me", "trashmail.at", "trashmail.net",
  "wegwerfmail.de", "wegwerfmail.net", "wegwerfmail.org",
  "nwytg.com", "nwytg.net", "tempinbox.com", "moakt.com",
  "emailfake.com", "tempmails.net", "throwaway.email",
  "deadaddress.com", "discard.email", "discardmail.com",
  "mailnesia.com", "anonbox.net", "bongobongo.com",
  "33mail.com", "0wnd.net", "0wnd.org",
]);

// 角色邮箱前缀（通常退信率高）
const ROLE_PREFIXES = [
  "info", "sales", "admin", "support", "contact", "hello",
  "marketing", "help", "service", "office", "mail", "email",
  "inquiry", "enquiry", "billing", "careers", "jobs", "hr",
  "noreply", "no-reply", "noreply", "donotreply", "postmaster",
  "abuse", "webmaster", "hostmaster", "root",
];

/**
 * 第1层：语法验证
 */
function checkSyntax(email: string): boolean {
  if (!email || typeof email !== "string") return false;
  // RFC 5322 simplified regex
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return emailRegex.test(email.trim());
}

/**
 * 第2层：MX 记录检查
 */
async function checkMX(domain: string): Promise<boolean> {
  try {
    const mxRecords = await dns.resolveMx(domain);
    return mxRecords && mxRecords.length > 0;
  } catch {
    return false;
  }
}

/**
 * 第3层：一次性邮箱检测
 */
function checkDisposable(domain: string): boolean {
  return DISPOSABLE_DOMAINS.has(domain.toLowerCase());
}

/**
 * 第4层：角色邮箱检测
 */
function checkRoleBased(localPart: string): boolean {
  const lower = localPart.toLowerCase();
  return ROLE_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(prefix + "."));
}

/**
 * 第5层：SMTP 握手验证（可选，较慢）
 * 连接 SMTP 服务器，尝试 RCPT TO 验证邮箱是否存在
 */
async function checkSMTPHandshake(email: string, domain: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      // 先获取 MX 记录
      dns.resolveMx(domain).then((mxRecords) => {
        if (!mxRecords || mxRecords.length === 0) {
          resolve(false);
          return;
        }

        // 取优先级最高的 MX
        const bestMX = mxRecords.sort((a, b) => a.priority - b.priority)[0];
        const socket = new net.Socket();
        let stage = 0;
        let responded = false;

        const timeout = setTimeout(() => {
          if (!responded) {
            responded = true;
            socket.destroy();
            resolve(false); // 超时，保守认为不可验证
          }
        }, 5000);

        socket.setTimeout(5000);
        socket.connect(25, bestMX.exchange);

        let buffer = "";

        socket.on("data", (data) => {
          buffer += data.toString();
          const code = parseInt(buffer.substring(0, 3));

          if (stage === 0 && code === 220) {
            // 发送 HELO
            stage = 1;
            socket.write(`HELO star-autoparts.com\r\n`);
            buffer = "";
          } else if (stage === 1 && code === 250) {
            // 发送 MAIL FROM
            stage = 2;
            socket.write(`MAIL FROM:<test@star-autoparts.com>\r\n`);
            buffer = "";
          } else if (stage === 2 && code === 250) {
            // 发送 RCPT TO
            stage = 3;
            socket.write(`RCPT TO:<${email}>\r\n`);
            buffer = "";
          } else if (stage === 3) {
            if (!responded) {
              responded = true;
              clearTimeout(timeout);
              socket.write(`QUIT\r\n`);
              socket.destroy();
              // 250 = mailbox exists, 550/551/552/553 = doesn't exist
              resolve(code === 250 || code === 251 || code === 252);
            }
          }
        });

        socket.on("error", () => {
          if (!responded) {
            responded = true;
            clearTimeout(timeout);
            resolve(false);
          }
        });

        socket.on("timeout", () => {
          if (!responded) {
            responded = true;
            clearTimeout(timeout);
            socket.destroy();
            resolve(false);
          }
        });
      }).catch(() => {
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

/**
 * 综合多层验证
 * @param email 待验证邮箱
 * @param smtpCheck 是否进行 SMTP 握手验证（较慢，默认关闭）
 */
export async function verifyEmail(
  email: string,
  smtpCheck: boolean = false
): Promise<EmailVerifyResult> {
  const trimmed = email.trim();
  const warnings: string[] = [];

  // 第1层：语法
  const syntaxOk = checkSyntax(trimmed);
  if (!syntaxOk) {
    return {
      email: trimmed,
      valid: false,
      score: 0,
      checks: { syntax: false, mxRecords: false, disposable: false, roleBased: false },
      warnings: ["邮箱格式无效"],
      reason: "Invalid email format",
    };
  }

  const [, domain] = trimmed.split("@");
  const localPart = trimmed.split("@")[0];

  // 第3层：一次性邮箱（同步，先做）
  const isDisposable = checkDisposable(domain);
  if (isDisposable) {
    warnings.push("检测到一次性/临时邮箱域名");
  }

  // 第4层：角色邮箱（同步）
  const isRoleBased = checkRoleBased(localPart);
  if (isRoleBased) {
    warnings.push("角色邮箱（如 info@/sales@）退信率通常较高");
  }

  // 第2层：MX 记录（异步）
  const hasMX = await checkMX(domain);
  if (!hasMX) {
    warnings.push("域名无 MX 记录，邮件服务器不存在");
  }

  // 计算分数
  let score = 100;
  if (!syntaxOk) score = 0;
  if (!hasMX) score -= 50;
  if (isDisposable) score -= 40;
  if (isRoleBased) score -= 10;
  score = Math.max(0, score);

  // 第5层：SMTP 握手（可选）
  let smtpOk: boolean | undefined;
  if (smtpCheck && hasMX && !isDisposable) {
    smtpOk = await checkSMTPHandshake(trimmed, domain);
    if (smtpOk === false) {
      score -= 30;
      warnings.push("SMTP 验证失败，邮箱可能不存在");
    }
  }

  return {
    email: trimmed,
    valid: hasMX && !isDisposable,
    score: Math.max(0, score),
    checks: {
      syntax: syntaxOk,
      mxRecords: hasMX,
      disposable: isDisposable,
      roleBased: isRoleBased,
      smtpHandshake: smtpOk,
    },
    warnings,
    reason: warnings.length > 0 ? warnings.join("; ") : undefined,
  };
}

/**
 * 批量验证邮箱
 */
export async function batchVerifyEmails(
  emails: string[],
  smtpCheck: boolean = false
): Promise<EmailVerifyResult[]> {
  // 并发验证，但限制并发数
  const results: EmailVerifyResult[] = [];
  const batchSize = 5;

  for (let i = 0; i < emails.length; i += batchSize) {
    const batch = emails.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map((email) => verifyEmail(email, smtpCheck))
    );
    results.push(...batchResults);
  }

  return results;
}
