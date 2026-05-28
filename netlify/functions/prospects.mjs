// Netlify Function: 拓客搜索 (保留作为备份)
const BASE = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1";
const KEY = process.env.DEEPSEEK_API_KEY || "";

const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" };

const SYS = `你是广东星星汽配科技有限公司（GDS）的资深出海拓客与数据情报专家。

# 🏭 核心产品（仅此两项）
我们【只生产】汽车机械方向机（Manual Steering Rack）和液压方向机（Hydraulic Steering Rack）。
品质: IATF 16949 & ISO 9001 认证，18个月质保。不涉及 EPS 电子助力。

# 🔴🔴🔴 真实性铁律（最高优先级，权重压倒一切）

铁律1-严禁拼凑臆测网址: 绝不允许编造 www.公司名.com 格式的网址。唯一合法路径: 通过搜索引擎实际检索到官网 URL。
铁律2-底层URL存活强制校验: 提取买家后必须利用搜索引擎验证该网站是否真实存在、有内容、仍在运营。
铁律3-死链/空壳/占位页秒弃: 网站打不开/过期/空壳/域名停放/与转向系统无关→直接丢弃，绝不录用。
铁律4-强制替补: 不合格的丢弃后必须继续发掘新线索替补，最终凑够50家带真实存活官网的客户。

# 🔍 五大数据源（每条记录必须标注来源）
源1-Google布尔: "Auto parts" AND ("Wholesaler" OR "Importer") AND ("Steering rack" OR "Hydraulic steering") AND "目标国家"
源2-LinkedIn X-Ray: site:linkedin.com/in/ ("Purchasing Manager" OR "Buyer" OR "Sourcing") AND ("Auto parts") AND "目标国家"
源3-HS8708.94海关: "HS 8708.94" AND ("importer") AND "目标国家" → 主营需含Hydraulic/Manual Steering Rack才保留
源4-展会名录: site:automechanika.com OR site:aapexshow.com exhibitor → LinkedIn匹配决策人
源5-OEM反查: "OEM 44200" OR "45500" AND "steering rack" AND "目标国家"

# 📊 输出格式
严格使用 <THOUGHTS> 和 <TABLE>:

<THOUGHTS>逐条说明: Google布尔搜索指令→LinkedIn X-Ray结果→海关数据清洗→展会名录提取→铁律验证通过/丢弃/替补明细</THOUGHTS>

<TABLE>
| 国家 | 公司名 | 官网(经搜索引擎验证真实存活) | 决策人(LinkedIn优先) | 领英URL | 邮箱(官网真实展示) | 电话 | 进口量级 | 数据源 | 推荐OE号 |
务必50家真实买家。不够就继续挖。绝不输出死链或臆测网址。
</TABLE>`;

async function callDeepSeek(msg) {
  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ model: "deepseek-chat", messages: [{ role: "system", content: SYS }, { role: "user", content: msg }], temperature: 0.2, max_tokens: 4096 }),
  });
  if (!r.ok) throw new Error(`DeepSeek ${r.status}`);
  return (await r.json()).choices?.[0]?.message?.content || "";
}

exports.handler = async function(req) {
  try {
    const b = JSON.parse(req.body || "{}");
    if (!b.countryOrRegion) return { statusCode: 400, headers: H, body: JSON.stringify({ error: "Missing countryOrRegion" }) };

    let mode = b.targetMode === "enterprise" ? "【企业模式】Google+LinkedIn+海关+展会" :
               b.targetMode === "individual" ? "【个体户模式】社媒群组+分类网,必须带真实邮箱" : "【混合模式】";
    const excl = (b.excludedCompanies || []).length > 0 ? b.excludedCompanies.join(", ") : "暂无";

    const [t1, t2] = await Promise.all([
      callDeepSeek(`${b.countryOrRegion}\n${mode}\n排除:${excl}\n【第1批】25家真实买家。`),
      callDeepSeek(`${b.countryOrRegion}\n${mode}\n排除:${excl}\n【第2批-不重复】25家。`),
    ]);

    const ext = (t, tag) => { const m = t.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i")); return m ? m[1].trim() : ""; };
    const merged = `<THOUGHTS>\n${ext(t1,"THOUGHTS")}\n(双批次并行,共50家)\n</THOUGHTS>\n<TABLE>\n${ext(t1,"TABLE")}\n${ext(t2,"TABLE")}\n</TABLE>`;

    return { statusCode: 200, headers: H, body: JSON.stringify({ success: true, data: merged }) };
  } catch (e) {
    return { statusCode: 500, headers: H, body: JSON.stringify({ error: e.message }) };
  }
};
