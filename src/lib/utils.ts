// 通用工具函数
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// 垃圾邮件关键词检测
const SPAM_TRIGGER_WORDS = [
  "free", "guaranteed", "no obligation", "no cost", "limited time",
  "act now", "buy now", "click here", "click below", "order now",
  "special promotion", "great offer", "risk free", "satisfaction guaranteed",
  "this won't last", "hurry up", "exclusive deal", "once in a lifetime",
  "100% free", "100% satisfied", "best price", "cheap", "discount",
  "lowest price", "save big", "winner", "you've won", "congratulations",
  "dear friend", "dear sir/madam", "to whom it may concern",
];

export function checkSpamScore(content: string): { score: number; found: string[] } {
  const lower = content.toLowerCase();
  const found: string[] = [];

  for (const word of SPAM_TRIGGER_WORDS) {
    if (lower.includes(word)) {
      found.push(word);
    }
  }

  const score = found.length;
  return { score, found };
}
