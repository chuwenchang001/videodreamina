// ── Taxonomy / Knowledge Base ─────────────────────────────────────────────
// Skill1 的「类目知识」。把平台 / 视频类型 / 商品类目的领域知识编码为常量,
// 在构造 prompt 时按需注入(非 RAG:知识内联,无外部检索)。
// 改动这里 = 升级 Skill 的领域认知,记得同步 PROMPT_VERSION。

export interface PlatformKB {
  id: string;
  label: string;
  durationHint: string; // 时长偏好
  audience: string; // 主力人群
  algoPreference: string; // 算法/分发偏好
  contentNorms: string[]; // 内容调性与惯例
  constraints: string[]; // 限制 / 容易踩坑
}

export interface VideoTypeKB {
  id: string;
  label: string;
  strengths: string[]; // 这种形态擅长什么
  bestFor: string; // 适合的品类 / 平台
  watchouts: string[]; // 注意事项
}

export interface CategoryKB {
  id: string;
  label: string;
  decisionHints: string[]; // 这个品类通常什么创意角度更有效
  riskNotes: string[]; // 合规 / 表达红线
}

// 11 个平台(短视频 + 海外社媒 + 电商,与前端/图片管线 id 完全一致)
export const PLATFORMS: PlatformKB[] = [
  {
    id: "tiktok",
    label: "TikTok",
    durationHint: "15–34s 为主,竖屏,trend 驱动",
    audience: "全球年轻用户,娱乐优先,梗与音乐文化强",
    algoPreference: "前 2 秒 hook + 完播 + 二创,trending sound/挑战助推",
    contentNorms: ["强娱乐性、节奏与卡点", "贴合 trend/meme/BGM", "视觉冲击与反转"],
    constraints: ["说教/慢节奏即划走", "需本地化,避免直接照搬国内表达"],
  },
  {
    id: "instagram",
    label: "Instagram",
    durationHint: "Reels 15–90s 竖屏为主;Feed 视频可方可竖,审美优先",
    audience: "海外年轻女性/生活方式人群,品牌审美敏感",
    algoPreference: "审美与互动 + Explore/Reels 分发,品牌调性一致性重要",
    contentNorms: ["视觉美学/质感、调色统一", "时尚/生活方式叙事", "aesthetic、aspirational"],
    constraints: ["廉价感/粗糙画面掉价", "品牌调性不一致会损伤形象"],
  },
  {
    id: "facebook",
    label: "Facebook",
    durationHint: "15–60s,竖屏/方屏均可,信息流场景",
    audience: "海外全年龄、家庭与大众消费,直响人群",
    algoPreference: "直响转化 + 社会证明,前 3 秒留住信息流用户,落地页/商品转化",
    contentNorms: ["利益点直给、benefit-driven", "高可读字幕 + 社会证明", "家庭安全、普适表达"],
    constraints: ["夸张前后对比/敏感属性定向受政策限制", "硬广疲劳需多创意轮换"],
  },
  {
    id: "shopee",
    label: "Shopee",
    durationHint: "9–60s 竖屏,商品视频/直播切片为主",
    audience: "东南亚价格敏感、促销驱动的电商买家",
    algoPreference: "商品页与 Feed 推荐,促销/优惠券/转化导向,挂车直接成交",
    contentNorms: ["卖点 + 价格 + 优惠直给", "明亮高饱和、促销氛围", "真实使用与开箱"],
    constraints: ["弱化品牌叙事、强化即时利益", "需本地化语言与大促节点(9.9/11.11)"],
  },
  {
    id: "lazada",
    label: "Lazada",
    durationHint: "9–60s 竖屏,商品视频与活动切片",
    audience: "东南亚电商买家,促销与品质并重",
    algoPreference: "商品推荐 + 大促分发,优惠券/LazMall 信任背书驱动转化",
    contentNorms: ["卖点与优惠清晰", "明亮促销视觉", "品质/正品背书"],
    constraints: ["以转化为先、叙事从简", "需贴合大促节奏与本地化"],
  },
  {
    id: "youtube",
    label: "YouTube",
    durationHint: "Shorts 15–60s 竖屏;长视频 1–10min 横屏,信息密度高",
    audience: "全球,教育/测评/how-to 接受度高",
    algoPreference: "前几秒留存 + 信息价值,Shorts 助推 + 长视频导流频道",
    contentNorms: ["清晰的价值主张/教学感", "测评、对比、how-to 友好", "结构化、有结论"],
    constraints: ["纯情绪化内容转化弱", "需有'学到东西'的获得感"],
  },
  {
    id: "amazon",
    label: "Amazon",
    durationHint: "15–30s,横/方屏,商品详情页与 Sponsored Brands 视频",
    audience: "高购买意图、理性比价的购物者",
    algoPreference: "商品页转化与关键词广告,功能/规格清晰、合规优先",
    contentNorms: ["功能/规格清晰演示", "解决真实使用问题", "干净、专业、信息密度高"],
    constraints: ["禁夸大与未证实宣称(平台审核严)", "避免站外促销倒计时类紧迫话术"],
  },
  {
    id: "douyin",
    label: "抖音",
    durationHint: "15–60s,竖屏 9:16,黄金前 3 秒决定完播",
    audience: "全年龄但偏年轻,兴趣电商,冲动消费强",
    algoPreference: "完播率 + 互动 + 转化,强推荐分发,挂车直接成交",
    contentNorms: ["前 3 秒强 hook(痛点/反差/利益点)", "节奏快、信息密度高", "口语化、有钩子的口播或字幕"],
    constraints: ["慢热铺垫会掉完播", "避免硬广感,需原生内容化"],
  },
  {
    id: "kuaishou",
    label: "快手",
    durationHint: "15–60s 为主,可略长,竖屏",
    audience: "下沉市场为主,信任'老铁'人设,复购粘性强",
    algoPreference: "关注/私域 + 普惠分发,主播信任驱动成交",
    contentNorms: ["真实、接地气、强人设", "直给利益与实在好处", "去精致化,生活感"],
    constraints: ["过度精致/广告腔会失真", "信任未建立时硬转化效果差"],
  },
  {
    id: "shipinhao",
    label: "视频号",
    durationHint: "30–90s,竖屏,可承接稍长叙事",
    audience: "偏 30+,微信生态,社交关系链分享",
    algoPreference: "社交推荐(点赞=朋友可见)+ 公私域结合,信任背书重要",
    contentNorms: ["有价值感/情感共鸣易被转发", "品牌信任与口碑导向", "适度正式、有调性"],
    constraints: ["纯叫卖难破圈", "依赖社交裂变,需有'值得转发'的点"],
  },
  {
    id: "xiaohongshu",
    label: "小红书",
    durationHint: "30s–3min,可竖可方,搜索流量重要",
    audience: "女性为主、一二线、追求精致生活与攻略",
    algoPreference: "搜索 + 标签关键词 + 收藏,'真实测评/个人经验'最吃香",
    contentNorms: ["第一人称真实体验、笔记感", "干货/对比/避雷有说服力", "审美在线、画面精致"],
    constraints: ["明显恰饭/夸大会被反感", "需埋搜索关键词与使用场景"],
  },
];

// 标准带货 6 类视频类型
export const VIDEO_TYPES: VideoTypeKB[] = [
  {
    id: "spoken_grass",
    label: "口播种草",
    strengths: ["快速直给卖点", "强转化", "制作轻、可批量"],
    bestFor: "美妆个护 / 食品饮料 / 日用快消;抖音 / 快手 / 视频号",
    watchouts: ["依赖人设与口条", "缺乏故事记忆点偏弱"],
  },
  {
    id: "narrative_short",
    label: "剧情短片",
    strengths: ["情感共鸣与记忆", "强传播/破圈", "塑造品牌"],
    bestFor: "情感/品牌向品类、礼赠场景;视频号 / 抖音 / Reels",
    watchouts: ["前期铺垫易掉完播", "卖点容易被故事淹没"],
  },
  {
    id: "funny_drama",
    label: "搞笑短剧",
    strengths: ["强娱乐性、高完播与互动", "夸张反转/梗制造记忆点", "易二创、破圈传播"],
    bestFor: "痛点鲜明或有反差感的大众消费品;TikTok / 抖音 / Reels",
    watchouts: [
      "笑点必须承载卖点:把产品亮点编进剧情冲突与反转,而不是硬贴广告",
      "梗与尺度需本地化、不冒犯目标人群",
      "节奏要快、包袱前置,3 秒内入戏制造笑点",
    ],
  },
  {
    id: "product_review",
    label: "产品测评",
    strengths: ["客观可信、数据说话", "降低决策门槛", "适合高客单理性决策"],
    bestFor: "3C 数码 / 家居家电 / 健康保健;小红书 / YouTube Shorts",
    watchouts: ["需真实数据/对比,避免虚假宣传", "节奏需控制不枯燥"],
  },
  {
    id: "unboxing",
    label: "开箱体验",
    strengths: ["第一视角真实感", "质感/颜值/惊喜放大", "适合新品/礼品"],
    bestFor: "颜值好物 / 新品首发 / 礼赠;小红书 / 抖音 / Reels",
    watchouts: ["产品本身要经得起特写", "缺爽点会平淡"],
  },
  {
    id: "comparison_experiment",
    label: "对比实验",
    strengths: ["可视化效果、眼见为实", "强说服力", "差异化记忆点"],
    bestFor: "功能可量化品类(清洁/家电/护肤功效/3C性能);抖音 / TikTok",
    watchouts: ["对比需公平可信", "夸张实验有合规与信任风险"],
  },
  {
    id: "kol_recommend",
    label: "KOL推荐",
    strengths: ["达人信任背书", "真实使用场景", "人群精准触达"],
    bestFor: "美妆个护 / 母婴 / 生活方式;小红书 / 抖音 / Reels",
    watchouts: ["需匹配达人调性与受众", "恰饭感重会反噬"],
  },
];

// 内置商品类目体系(AI 自动归类的目标集合)
export const CATEGORIES: CategoryKB[] = [
  {
    id: "beauty_personal_care",
    label: "美妆个护",
    decisionHints: ["功效前后对比/上脸质感最具说服力", "口播种草 + KOL 推荐组合强", "情感与自我表达切入"],
    riskNotes: ["避免绝对化功效与医疗暗示(如'治疗/根治')", "成分宣称需可支撑"],
  },
  {
    id: "food_beverage",
    label: "食品饮料",
    decisionHints: ["食欲感官放大(特写/音效)", "场景化(办公室/健身/解馋)", "口播种草高效"],
    riskNotes: ["不得宣称保健/医疗功效", "口味体验避免夸大"],
  },
  {
    id: "digital_3c",
    label: "3C 数码",
    decisionHints: ["参数/性能可视化、测评与对比", "解决真实使用痛点", "信息密度与结论清晰"],
    riskNotes: ["性能数据需真实", "兼容性/续航宣称谨慎"],
  },
  {
    id: "home_appliance",
    label: "家居家电",
    decisionHints: ["对比实验最直观(清洁力/降噪/效率)", "使用场景演示", "省心/省时利益点"],
    riskNotes: ["效果对比需公平", "安全与能耗宣称合规"],
  },
  {
    id: "apparel_accessories",
    label: "服饰鞋包",
    decisionHints: ["穿搭/上身效果与审美", "开箱质感 + 多场景搭配", "风格与身份认同"],
    riskNotes: ["材质/产地宣称真实", "避免身材焦虑式表达"],
  },
  {
    id: "maternal_baby",
    label: "母婴亲子",
    decisionHints: ["安全/成分信任优先", "真实育儿场景与 KOL 背书", "温情叙事易共鸣"],
    riskNotes: ["安全与功效宣称极严", "不得制造育儿焦虑或医疗暗示"],
  },
  {
    id: "sports_outdoor",
    label: "运动户外",
    decisionHints: ["性能实测/极限场景对比", "热血/自我突破情绪", "功能可量化"],
    riskNotes: ["防护/性能数据真实", "极限演示注意安全免责"],
  },
  {
    id: "health_wellness",
    label: "健康保健",
    decisionHints: ["可信、克制、利益点清晰", "测评/成分解析", "理性人群共鸣"],
    riskNotes: ["严禁疾病治疗/预防等医疗宣称", "效果表述需保守合规"],
  },
  {
    id: "pet",
    label: "宠物用品",
    decisionHints: ["萌宠真实反应/前后对比", "情感陪伴叙事", "开箱与使用场景"],
    riskNotes: ["健康/营养宣称谨慎", "避免不当喂养引导"],
  },
  {
    id: "ai_saas",
    label: "AI SaaS 软件",
    decisionHints: [
      "'手动 vs 用 AI' 的效率前后对比最直观(对比实验)",
      "真实工作流 / 屏幕录屏 Demo 演示能力(产品测评)",
      "把抽象能力翻译成具体可量化收益:省时间 / 降成本 / 提质提效",
      "场景化单一痛点切入(如'1 分钟出 100 条文案'),口播种草直给",
      "B 端可叠加客户案例 / ROI 背书,C 端突出'小白也能用'",
    ],
    riskNotes: [
      "不夸大能力边界,避免'全自动/100% 准确/取代人工'等绝对化宣称",
      "数据安全与隐私合规表述需谨慎(尤其涉及企业数据)",
      "演示效果需真实可复现,不得用挑选过的极端案例误导",
      "免费/试用/价格等承诺要与实际一致,避免诱导",
    ],
  },
  {
    id: "software_tools",
    label: "软件工具 / App",
    decisionHints: ["核心功能 Demo 直观演示", "解决一个高频具体痛点", "前后效率对比 / how-to 教学", "突出免费或低门槛上手"],
    riskNotes: ["功能与兼容性宣称真实", "隐私权限与收费项透明", "避免夸大效果"],
  },
  {
    id: "games",
    label: "游戏",
    decisionHints: ["高光玩法 / 名场面剪辑做钩子", "剧情向或爽感对比", "真实试玩第一视角", "福利/开服节点造势"],
    riskNotes: ["实机画面与宣传一致,标注非实机", "概率/付费机制合规", "适龄提示与防沉迷"],
  },
  {
    id: "education_training",
    label: "教育培训",
    decisionHints: ["学员真实成长/前后对比", "干货知识点直给种草", "名师/方法论信任背书", "痛点(焦虑)→解决方案叙事"],
    riskNotes: ["禁夸大效果与升学/考证承诺", "不制造教育焦虑", "资质与师资真实"],
  },
  {
    id: "knowledge_content",
    label: "知识付费 / 数字内容",
    decisionHints: ["金句/高信息密度切片做钩子", "解决具体认知痛点", "作者/IP 人设背书", "试看片段种草"],
    riskNotes: ["不夸大'学了就能赚/逆袭'", "版权合规", "效果表述克制"],
  },
  {
    id: "home_furniture",
    label: "家居家具",
    decisionHints: ["空间改造前后对比", "质感/细节特写开箱", "真实居家场景搭配", "收纳/省空间痛点演示"],
    riskNotes: ["材质/环保/尺寸宣称真实", "安装与售后说明清楚"],
  },
  {
    id: "kitchenware",
    label: "厨具餐厨",
    decisionHints: ["实测做菜过程演示", "不粘/省力/清洁对比实验", "颜值摆盘开箱", "食欲感官放大"],
    riskNotes: ["材质安全(食品级/不含有害物)宣称合规", "效果对比公平"],
  },
  {
    id: "jewelry_watch",
    label: "珠宝钟表配饰",
    decisionHints: ["光泽/工艺细节特写开箱", "佩戴上身效果", "礼赠/情感场景叙事", "稀缺与身份认同"],
    riskNotes: ["材质/克重/成色真实", "保值/升值宣称谨慎", "避免诱导攀比"],
  },
  {
    id: "luxury",
    label: "奢侈品 / 高端",
    decisionHints: ["品牌调性与审美一致(剧情/Reels)", "工艺传承叙事", "克制不叫卖、塑造向往感", "质感细节特写"],
    riskNotes: ["不做低价叫卖伤品牌", "正品与渠道合规", "避免攀比焦虑"],
  },
  {
    id: "automotive",
    label: "汽车及用品",
    decisionHints: ["性能/空间/安全实测", "真实驾乘场景", "改装/用品前后对比", "参数可视化测评"],
    riskNotes: ["性能/续航/安全数据真实", "驾驶演示注意安全免责", "排放/油耗宣称合规"],
  },
  {
    id: "travel_hospitality",
    label: "旅游出行",
    decisionHints: ["目的地大片/沉浸视觉钩子", "真实体验 Vlog 种草", "攻略干货(性价比/避坑)", "情绪向治愈叙事"],
    riskNotes: ["图文与实际相符不虚假宣传", "价格/退改政策透明", "安全提示"],
  },
  {
    id: "dining_local",
    label: "餐饮到店",
    decisionHints: ["食欲特写/出餐瞬间钩子", "探店真实体验", "套餐性价比直给", "排队/招牌氛围营造"],
    riskNotes: ["分量/价格/到店核销真实", "卫生与食品安全合规", "不夸大口味"],
  },
  {
    id: "finance_insurance",
    label: "金融保险理财",
    decisionHints: ["真实需求场景痛点切入", "克制可信、强信任", "保障/收益用例化讲清", "口播/测评讲解型"],
    riskNotes: ["严禁承诺收益/保本/夸大保障", "风险提示与资质披露必备", "合规话术,不诱导"],
  },
  {
    id: "home_service",
    label: "家装 / 本地服务",
    decisionHints: ["施工/服务前后对比", "真实案例与口碑背书", "痛点(踩坑)→解决方案", "报价/流程透明讲解"],
    riskNotes: ["案例真实可溯", "报价与承诺一致", "资质与售后说明"],
  },
  {
    id: "medical_aesthetics",
    label: "医美 / 口腔",
    decisionHints: ["真实案例克制呈现", "专业/资质信任背书", "科普答疑降低顾虑", "测评/对比型理性沟通"],
    riskNotes: ["医疗广告极严:禁前后对比夸大与疗效承诺", "需资质与风险告知", "不制造容貌焦虑"],
  },
  {
    id: "supplements",
    label: "膳食营养补剂",
    decisionHints: ["成分/配方科普解析", "场景化需求(熬夜/健身/护眼)", "克制可信、KOL/测评背书", "服用便捷与口感"],
    riskNotes: ["严禁疾病治疗/预防等医疗宣称", "功效表述保守合规", "不替代药物提示"],
  },
  {
    id: "toys_collectibles",
    label: "玩具潮玩手办",
    decisionHints: ["开箱惊喜/细节质感", "盲盒拆盒爽感", "收藏/情感共鸣叙事", "萌点/趣味演示"],
    riskNotes: ["适龄与安全材质标注", "盲盒概率合规不诱导", "避免诱导未成年过度消费"],
  },
  {
    id: "stationery_office",
    label: "文具办公",
    decisionHints: ["手感/书写实测演示", "颜值开箱与桌面搭配", "效率/收纳痛点解决", "学生/职场场景种草"],
    riskNotes: ["材质安全与参数真实", "效果不夸大"],
  },
  {
    id: "daily_cleaning",
    label: "日化清洁",
    decisionHints: ["去污/清洁力对比实验最直观", "使用前后强反差", "省力省事痛点演示", "口播直给卖点"],
    riskNotes: ["清洁效果对比公平真实", "成分安全与使用说明合规", "不夸大杀菌/消毒功效"],
  },
  {
    id: "fresh_grocery",
    label: "生鲜食材",
    decisionHints: ["新鲜质感/产地溯源钩子", "烹饪成品食欲放大", "产地直供/性价比直给", "真实开箱与品控展示"],
    riskNotes: ["产地/规格/保鲜宣称真实", "食品安全与冷链合规", "分量与图相符"],
  },
  {
    id: "other",
    label: "其他/通用",
    decisionHints: ["回归核心痛点与利益点", "按平台与视频类型选最稳形态", "差异化卖点优先"],
    riskNotes: ["避免无依据的绝对化宣称"],
  },
];

// 供 zod enum 与 prompt 注入复用的 id 列表
export const PLATFORM_IDS = PLATFORMS.map((p) => p.id) as [string, ...string[]];
export const VIDEO_TYPE_IDS = VIDEO_TYPES.map((v) => v.id) as [string, ...string[]];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [string, ...string[]];

export const getPlatform = (id: string) => PLATFORMS.find((p) => p.id === id);
export const getVideoType = (id: string) => VIDEO_TYPES.find((v) => v.id === id);
export const getCategory = (id: string) => CATEGORIES.find((c) => c.id === id);
