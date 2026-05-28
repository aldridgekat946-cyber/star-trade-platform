// ============================================================
// 邮件发送速率限制器 - 防止因发送过快被标记为垃圾邮件
// ============================================================

interface RateLimitConfig {
  minIntervalMs: number;   // 最小发送间隔（毫秒）
  maxIntervalMs: number;   // 最大发送间隔（毫秒）
  maxPerHour: number;      // 每小时最大发送量
  maxPerDay: number;       // 每日最大发送量
  sendWindowStart: number; // 发送窗口开始时间（0-23）
  sendWindowEnd: number;   // 发送窗口结束时间（0-23）
  pauseOnBounce: boolean;  // 退信时是否暂停
  bounceThreshold: number; // 连续退信阈值，达到后暂停
}

const DEFAULT_CONFIG: RateLimitConfig = {
  minIntervalMs: 3000,    // 最少 3 秒
  maxIntervalMs: 10000,   // 最多 10 秒
  maxPerHour: 50,         // 每小时 50 封
  maxPerDay: 200,         // 每天 200 封
  sendWindowStart: 0,     // 全天
  sendWindowEnd: 24,
  pauseOnBounce: true,
  bounceThreshold: 5,
};

export class RateLimiter {
  private config: RateLimitConfig;
  private sentThisHour: number = 0;
  private sentToday: number = 0;
  private consecutiveBounces: number = 0;
  private lastSendTime: number = 0;
  private hourResetTimer: NodeJS.Timeout | null = null;
  private dayResetTimer: NodeJS.Timeout | null = null;
  private paused: boolean = false;
  private pauseReason: string = "";

  // 退信追踪
  private bounceLog: { email: string; reason: string; time: number }[] = [];
  private sendLog: { email: string; time: number; success: boolean }[] = [];

  constructor(config?: Partial<RateLimitConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.setupTimers();
  }

  private setupTimers() {
    // 每小时重置
    const now = new Date();
    const nextHour = new Date(now);
    nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
    const msToNextHour = nextHour.getTime() - now.getTime();

    this.hourResetTimer = setTimeout(() => {
      this.sentThisHour = 0;
      // 重新设置定时器
      this.hourResetTimer = setInterval(() => {
        this.sentThisHour = 0;
      }, 3600000);
    }, msToNextHour);

    // 每天重置
    const nextDay = new Date(now);
    nextDay.setDate(nextDay.getDate() + 1);
    nextDay.setHours(0, 0, 0, 0);
    const msToNextDay = nextDay.getTime() - now.getTime();

    this.dayResetTimer = setTimeout(() => {
      this.sentToday = 0;
      this.dayResetTimer = setInterval(() => {
        this.sentToday = 0;
      }, 86400000);
    }, msToNextDay);
  }

  /**
   * 检查当前是否在发送窗口内
   */
  isInSendWindow(): boolean {
    const hour = new Date().getHours();
    return hour >= this.config.sendWindowStart && hour < this.config.sendWindowEnd;
  }

  /**
   * 获取到达每日上限还需要多久
   */
  private getTimeUntilHourReset(): number {
    const now = new Date();
    const nextHour = new Date(now);
    nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
    return nextHour.getTime() - now.getTime();
  }

  /**
   * 获取到达每小时上限还需要多久
   */
  private getTimeUntilDayReset(): number {
    const now = new Date();
    const nextDay = new Date(now);
    nextDay.setDate(nextDay.getDate() + 1);
    nextDay.setHours(0, 0, 0, 0);
    return nextDay.getTime() - now.getTime();
  }

  /**
   * 在发送前调用，返回是否可以发送及需要等待的毫秒数
   */
  async waitForSlot(): Promise<{ canSend: boolean; waitMs: number; reason?: string }> {
    // 检查暂停
    if (this.paused) {
      return { canSend: false, waitMs: 0, reason: this.pauseReason };
    }

    // 检查每日上限
    if (this.sentToday >= this.config.maxPerDay) {
      const waitMs = this.getTimeUntilDayReset();
      return {
        canSend: false,
        waitMs,
        reason: `已达每日发送上限 (${this.config.maxPerDay}封)，${Math.ceil(waitMs / 3600000)}小时后重置`,
      };
    }

    // 检查每小时上限
    if (this.sentThisHour >= this.config.maxPerHour) {
      const waitMs = this.getTimeUntilHourReset();
      return {
        canSend: false,
        waitMs,
        reason: `已达每小时发送上限 (${this.config.maxPerHour}封)，${Math.ceil(waitMs / 60000)}分钟后重置`,
      };
    }

    // 检查发送窗口
    if (!this.isInSendWindow()) {
      return {
        canSend: false,
        waitMs: 0,
        reason: `当前不在发送窗口内 (${this.config.sendWindowStart}:00-${this.config.sendWindowEnd}:00)`,
      };
    }

    // 计算需要的间隔
    const elapsed = Date.now() - this.lastSendTime;
    const requiredWait = this.config.minIntervalMs +
      Math.random() * (this.config.maxIntervalMs - this.config.minIntervalMs);

    if (elapsed < requiredWait) {
      return { canSend: true, waitMs: requiredWait - elapsed };
    }

    return { canSend: true, waitMs: 0 };
  }

  /**
   * 记录一次成功发送
   */
  recordSend(email: string, success: boolean, bounceReason?: string) {
    this.sentThisHour++;
    this.sentToday++;
    this.lastSendTime = Date.now();

    this.sendLog.push({ email, time: Date.now(), success });

    if (success) {
      this.consecutiveBounces = 0;
    } else {
      this.consecutiveBounces++;
      this.bounceLog.push({
        email,
        reason: bounceReason || "未知原因",
        time: Date.now(),
      });

      // 检查连续退信阈值
      if (
        this.config.pauseOnBounce &&
        this.consecutiveBounces >= this.config.bounceThreshold
      ) {
        this.paused = true;
        this.pauseReason = `连续退信 ${this.consecutiveBounces} 封，已自动暂停。请检查 SMTP 配置和邮件内容后手动恢复。`;
      }
    }
  }

  /**
   * 恢复发送
   */
  resume() {
    this.paused = false;
    this.consecutiveBounces = 0;
    this.pauseReason = "";
  }

  /**
   * 获取统计信息
   */
  getStats() {
    const totalSent = this.sendLog.length;
    const totalBounces = this.bounceLog.length;
    const bounceRate = totalSent > 0 ? (totalBounces / totalSent) * 100 : 0;

    return {
      sentThisHour: this.sentThisHour,
      sentToday: this.sentToday,
      totalSent,
      totalBounces,
      consecutiveBounces: this.consecutiveBounces,
      bounceRate: Math.round(bounceRate * 100) / 100,
      paused: this.paused,
      pauseReason: this.pauseReason,
      recentBounces: this.bounceLog.slice(-10),
    };
  }

  /**
   * 获取退信详情
   */
  getBounceLog() {
    return [...this.bounceLog];
  }

  /**
   * 清理资源
   */
  destroy() {
    if (this.hourResetTimer) clearInterval(this.hourResetTimer);
    if (this.dayResetTimer) clearInterval(this.dayResetTimer);
  }
}

// 全局单例
let globalLimiter: RateLimiter | null = null;

export function getRateLimiter(config?: Partial<RateLimitConfig>): RateLimiter {
  if (!globalLimiter) {
    globalLimiter = new RateLimiter(config);
  }
  return globalLimiter;
}
