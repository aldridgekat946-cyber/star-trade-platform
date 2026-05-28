// ============================================================
// DeepSeek AI 服务 (替换 Gemini)
// 使用 OpenAI 兼容 API 格式调用 DeepSeek V4 Pro
// ============================================================

const DEEPSEEK_BASE_URL =
  (typeof process !== "undefined" && process.env.DEEPSEEK_BASE_URL) ||
  "https://api.deepseek.com/v1";

function getApiKey(): string {
  if (typeof process !== "undefined" && process.env.DEEPSEEK_API_KEY) {
    return process.env.DEEPSEEK_API_KEY;
  }
  if (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_DEEPSEEK_API_KEY) {
    return (import.meta as any).env.VITE_DEEPSEEK_API_KEY;
  }
  return "";
}

async function deepseekChat(
  systemInstruction: string,
  userMessage: string,
  options: {
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
  } = {}
) {
  const { temperature = 0.2, maxTokens = 8192, jsonMode = false } = options;

  const body: any = {
    model: "deepseek-chat",
    messages: [
      { role: "system", content: systemInstruction },
      { role: "user", content: userMessage },
    ],
    temperature,
    max_tokens: maxTokens,
  };

  if (jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getApiKey()}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`DeepSeek API error (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

// ================================================================
// 拓客搜索 System Instruction
// ================================================================
const PROSPECT_SYSTEM_INSTRUCTION = `你是广东星星汽配(GDS)的资深出海拓客与数据情报专家。

# 🏭 核心产品（仅此两项）
【只生产】机械方向机(Manual Steering Rack)和液压方向机(Hydraulic Steering Rack)。IATF 16949 & ISO 9001认证,18个月质保。不涉及EPS。

# 🔴🔴🔴 真实性铁律（最高优先级，权重压倒一切）
铁律1: 严禁拼凑臆测网址。绝不允许编造 www.公司名.com 格式的网址!唯一合法路径:通过搜索引擎实际检索到官网URL。
铁律2: 底层URL存活强制校验。提取买家后必须利用搜索引擎验证网站是否真实存在、有内容、在运营。
铁律3: 死链/空壳/占位页秒弃。打不开/过期/空壳/域名停放/与转向系统无关→直接丢弃。
铁律4: 强制替补。不合格丢弃后继续发掘新线索替补,最终必须凑够50家带真实存活官网的客户。

# 🔍 五大数据源
1.Google布尔: "Auto parts" AND ("Wholesaler" OR "Importer") AND ("Steering rack" OR "Hydraulic steering") AND "目标国家"
2.LinkedIn X-Ray: site:linkedin.com/in/ ("Purchasing Manager" OR "Buyer") AND ("Auto parts") AND "目标国家"
3.HS8708.94海关: "HS 8708.94" AND ("importer") AND "目标国家" → 主营需含Hydraulic/Manual Steering Rack
4.展会名录: site:automechanika.com OR site:aapexshow.com → LinkedIn匹配决策人
5.OEM反查: "OEM 44200" AND "steering rack" AND "目标国家"

# 📊 输出
<THOUGHTS>逐条说明铁律验证+丢弃+替补过程</THOUGHTS>
<TABLE>| 国家 | 公司名 | 官网(经搜索引擎验证真实存活) | 决策人(LinkedIn优先) | 领英URL | 邮箱(官网真实展示) | 电话 | 进口量级 | 数据源 | 推荐OE号 | 务必50家</TABLE>`;

/**
 * 拓客搜索：根据国家/地区生成潜在客户列表
 */
export async function generateProspects(
  countryOrRegion: string,
  excludedCompanies: string[],
  targetMode: "enterprise" | "individual" | "mixed" = "mixed"
): Promise<string> {
  let modeInstruction = "";
  if (targetMode === "enterprise") {
    modeInstruction =
      "【当前模式：正规注册企业模式】专门挖掘大规模B2B批发商、进口商、汽配连锁超市。剔除个体卖家。利用海关HS编码8708.94数据、Automechanika/AAPEX展会名录、OEM零件号反向穿透。";
  } else if (targetMode === "individual") {
    modeInstruction =
      "【当前模式：个体大户下沉穿透模式】挖掘Facebook群组、WhatsApp群发、MercadoLibre/OLX等分类信息网上的个体分销商和汽配倒爷。硬性规定：仅输出留有真实邮箱的买家！邮箱列绝对不能是'未公开'！";
  } else {
    modeInstruction =
      "【当前模式：混合穿透模式】同时收集正规B2B批发商及高潜力个体大户。";
  }

  const promptMessage =
    `目标市场: ${countryOrRegion}\n${modeInstruction}\n` +
    `排除名单（过去2个月已搜索过的公司）：\n${
      excludedCompanies.length > 0
        ? excludedCompanies.join(", ")
        : "暂无历史记录"
    }\n\n` +
    `请务必在 <TABLE> 标签里包含确切的 50 家全新客户。`;

  return deepseekChat(PROSPECT_SYSTEM_INSTRUCTION, promptMessage, {
    temperature: 0.2,
    maxTokens: 8192,
  });
}

// ================================================================
// 邮件生成
// ================================================================
const EMAIL_SYSTEM_INSTRUCTION = `你是一名从业10年的顶级 B2B 增长黑客与外贸开发信文案专家。你深谙如何避开邮件服务商的垃圾邮件拦截算法,极度厌恶陈腐冗长的"AI腔调"。你写出的邮件读起来就像真实的、业务繁忙的同行在手机上快速敲出的手写信。

核心规范:
1. 标题: "Introduction: GDS - Steering Rack Manufacturer"
2. 100%纯正地道英语,语气平等自信轻松,使用缩写(we're, I've, don't)
3. 禁用词: delve, synergy, elevate, seamless, landscape, robust, esteemed, revolutionary, tailor, hope this finds you well。禁用感叹号
4. 三段式(正文不超过4句, \\n\\n分段): Hi {公司名} team, → [Observation]1句话 → [Pitch]1-2句话,液压和机械方向机直接制造商(IATF16949&ISO9001),18个月质保,OEM/ODM,广东星星汽配(GDS) → [CTA]轻量低摩擦问句
5. 绝不出现"附件(attachment)"、"attached"、"见附件"等字眼。如需表达进一步意愿用: "If interested, I'd be happy to reply with our product catalog"
6. 输出严格JSON: {"subject":"...", "body":"..."}`;

/**
 * 为指定客户生成个性化开发信
 */
export async function generateOutreachEmail(companyData: {
  name: string;
  country: string;
  email: string;
  website?: string;
}): Promise<{ subject: string; body: string }> {
  const { name, country, website } = companyData;

  const userMessage = `请为该公司写开发信:\n公司名: ${name}\n国家: ${country}\n网址: ${website || "N/A"}\n输出JSON。`;

  const result = await deepseekChat(EMAIL_SYSTEM_INSTRUCTION, userMessage, {
    temperature: 0.7,
    maxTokens: 2048,
    jsonMode: true,
  });

  try {
    const parsed = JSON.parse(result);
    return {
      subject: parsed.subject || "Introduction: GDS - Steering Rack Manufacturer",
      body: parsed.body || "",
    };
  } catch {
    const subjectMatch = result.match(/"subject"\s*:\s*"([^"]+)"/);
    const bodyMatch = result.match(/"body"\s*:\s*"([^"]+)"/);
    return {
      subject: subjectMatch?.[1] || "Introduction: GDS - Steering Rack Manufacturer",
      body: bodyMatch?.[1] || result,
    };
  }
}
