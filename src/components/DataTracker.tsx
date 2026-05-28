// DataTracker.tsx - 数据追踪面板 (退信率、发送统计)
import { useState, useEffect } from "react";
import { BarChart3, Mail, AlertTriangle, CheckCircle2, TrendingDown, RefreshCw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface BounceStats {
  sentThisHour: number;
  sentToday: number;
  totalSent: number;
  totalBounces: number;
  consecutiveBounces: number;
  bounceRate: number;
  paused: boolean;
  pauseReason: string;
  recentBounces: { email: string; reason: string; time: number }[];
}

export default function DataTracker() {
  const [stats, setStats] = useState<BounceStats | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/bounce-stats");
      const data = await res.json();
      setStats(data);
    } catch (err) {
      console.error("Failed to fetch stats:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 10000); // 10秒刷新
    return () => clearInterval(interval);
  }, []);

  const handleResume = async () => {
    await fetch("/api/bounce-stats", { method: "POST" });
    fetchStats();
  };

  const getBounceRateColor = (rate: number) => {
    if (rate < 5) return "text-green-500";
    if (rate < 15) return "text-yellow-500";
    return "text-red-500";
  };

  const getBounceRateBg = (rate: number) => {
    if (rate < 5) return "bg-green-50 border-green-200";
    if (rate < 15) return "bg-yellow-50 border-yellow-200";
    return "bg-red-50 border-red-200";
  };

  return (
    <div className="flex-1 p-4 md:p-8 overflow-y-auto">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-2xl font-light tracking-tight">
              数据追踪：<span className="font-bold">发送统计与退信分析</span>
            </h2>
            <p className="text-sm text-muted-foreground mt-1">实时追踪邮件送达率、退信率和发送信誉</p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchStats} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            刷新
          </Button>
        </div>

        {/* 核心指标卡片 */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">今日发送</CardDescription>
              <CardTitle className="text-3xl">{stats?.sentToday ?? "-"}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center text-xs text-muted-foreground">
                <Mail className="w-3 h-3 mr-1" />
                今日/上限 {stats ? `200` : "-"}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">总发送量</CardDescription>
              <CardTitle className="text-3xl">{stats?.totalSent ?? "-"}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center text-xs text-muted-foreground">
                <BarChart3 className="w-3 h-3 mr-1" />
                历史累计
              </div>
            </CardContent>
          </Card>

          <Card className={stats ? getBounceRateBg(stats.bounceRate) : ""}>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">退信率</CardDescription>
              <CardTitle className={`text-3xl ${stats ? getBounceRateColor(stats.bounceRate) : ""}`}>
                {stats ? `${stats.bounceRate}%` : "-"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center text-xs text-muted-foreground">
                <TrendingDown className="w-3 h-3 mr-1" />
                退信 {stats?.totalBounces ?? "-"} 封
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">发送器状态</CardDescription>
              <CardTitle className="text-xl">
                {stats?.paused ? (
                  <Badge variant="destructive" className="text-sm">
                    <AlertTriangle className="w-4 h-4 mr-1" />
                    已暂停
                  </Badge>
                ) : (
                  <Badge className="bg-green-500 text-sm">
                    <CheckCircle2 className="w-4 h-4 mr-1" />
                    正常运行
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats?.paused ? (
                <Button variant="outline" size="sm" onClick={handleResume} className="w-full mt-1">
                  手动恢复发送
                </Button>
              ) : (
                <div className="text-xs text-muted-foreground">
                  连续退信: {stats?.consecutiveBounces ?? 0}/5
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* 暂停原因 */}
        {stats?.paused && stats.pauseReason && (
          <div className="bg-red-50 border border-red-200 p-4 rounded-lg text-sm text-red-700">
            <AlertTriangle className="w-4 h-4 inline-block mr-2" />
            {stats.pauseReason}
          </div>
        )}

        {/* 退信率优化建议 */}
        {stats && stats.bounceRate > 5 && (
          <Card className="border-yellow-200 bg-yellow-50">
            <CardHeader>
              <CardTitle className="text-sm flex items-center">
                <AlertTriangle className="w-4 h-4 mr-2 text-yellow-600" />
                退信率优化建议
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-yellow-800">
                {stats.bounceRate > 15 && (
                  <>
                    <li>• 退信率超过 15%，建议立即暂停发送并检查邮箱列表质量</li>
                    <li>• 使用"邮箱验证"功能对所有待发邮箱进行 MX + 一次性邮箱检测</li>
                    <li>• 检查 SMTP 服务器是否被列入黑名单</li>
                  </>
                )}
                {stats.bounceRate > 5 && stats.bounceRate <= 15 && (
                  <>
                    <li>• 退信率偏高 (5-15%)，建议对邮箱列表进行清洗</li>
                    <li>• 移除角色邮箱 (info@, sales@等)</li>
                    <li>• 降低发送速率，每封间隔延长到 8-10 秒</li>
                  </>
                )}
                <li>• 确保邮件内容不包含垃圾词（使用邮件工作台的垃圾词检测）</li>
                <li>• 使用纯文本 + HTML 双格式发送，提高信任度</li>
              </ul>
            </CardContent>
          </Card>
        )}

        {/* 最近退信记录 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">最近退信记录</CardTitle>
            <CardDescription>最近 10 条退信详情</CardDescription>
          </CardHeader>
          <CardContent>
            {!stats?.recentBounces || stats.recentBounces.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">暂无退信记录 🎉</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="py-2 pr-4">时间</th>
                      <th className="py-2 pr-4">邮箱</th>
                      <th className="py-2">原因</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recentBounces.map((b, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="py-2 pr-4 whitespace-nowrap">
                          {new Date(b.time).toLocaleTimeString()}
                        </td>
                        <td className="py-2 pr-4 font-mono text-red-600">{b.email}</td>
                        <td className="py-2 text-red-500 max-w-[300px] truncate">{b.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
