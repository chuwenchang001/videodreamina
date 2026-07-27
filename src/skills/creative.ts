import { z } from "zod";
import { SkillName } from "@prisma/client";
import type { Skill } from "./types.js";
import { completeJson } from "../llm/openai.js";
import { getPlatform, getVideoType } from "./product-understanding/taxonomy.js";
import { getLanguage, normalizeDuration } from "./languages.js";

// Skill2(合并版):承接 Skill1 的创意决策,直接产出可拍摄/可生成的广告视频分镜脚本。
// 变更说明:原"创意概念(Creative)"与"分镜脚本(Video Script)"两步合并为这一步。
//  - 严格承接 Skill1 的 recommendedDirection / platformStrategy / videoTypeStrategy / executionHints,
//    不重新挑选方向;
//  - 依据【平台 durationHint × 视频类型节奏】决策视频总时长,并拆分到每个分镜。
const PROMPT_VERSION = "creative-script-v2";

// 单个分镜(保持可直接喂给视频生成模型)
const Scene = z.object({
  index: z.number().int().describe("分镜序号,从 0 开始"),
  durationSec: z.number().describe("本镜时长(秒)"),
  shotType: z.string().describe("景别,如 特写/中景/全景"),
  visual: z
    .string()
    .describe(
      "画面内容详述,具体到可直接作为视频生成模型提示词;若本镜展示产品,需在文本中以 @<产品图片URL> 标注"
    ),
  productShot: z
    .boolean()
    .describe("本镜是否展示产品主体;为 true 时 visual 必须包含 @<产品图片URL>"),
  cameraMovement: z.string().describe("运镜,如 推/拉/摇/固定"),
  voiceover: z.string().describe("旁白/台词,没有则空字符串"),
  bgm: z.string().describe("音乐/音效提示"),
});

// Skill2 输出:承接决策的完整分镜脚本(供 Skill3 视频生成消费)
const VideoScript = z.object({
  chosenDirection: z.string().describe("承接的 Skill1 recommendedDirection,并说明如何落地"),
  title: z.string().describe("视频标题"),
  durationSec: z.number().describe("决策出的视频总时长(秒)"),
  durationRationale: z.string().describe("时长决策依据(引用平台时长建议与视频类型节奏)"),
  aspectRatio: z.string().describe("画幅,如 9:16 / 16:9 / 1:1"),
  hook: z.string().describe("前 3 秒钩子,承接平台开场策略"),
  scenes: z.array(Scene).min(3).max(8).describe("分镜列表,各镜时长之和应等于 durationSec"),
  cta: z.string().describe("结尾引导/转化动作"),
  taglines: z.array(z.string()).describe("2-4 个候选 slogan"),
});

const SYSTEM_PROMPT = `你是一名资深广告短视频导演兼编剧。你的任务是:严格承接上游"商品理解 + 创意决策"的结论,
把已经选定的创意方向直接落成一支可拍摄、可喂给视频生成模型的分镜脚本。
你不重新挑选创意方向,而是执行上游已决策的 recommendedDirection;并让脚本完全贴合指定的投放平台、视频类型、目标语种与时长。
画面描述要具体到能直接作为视频生成模型的提示词。
语言规则:每个分镜的 voiceover(台词/旁白/口播)必须用【目标语种】撰写;成片不需要屏幕字幕/花字;
其余说明性字段(visual、shotType、cameraMovement、durationRationale 等)一律用中文,便于运营查看。`;

export const creative: Skill = {
  name: SkillName.CREATIVE,
  async run(ctx) {
    const pu = ctx.outputs.PRODUCT_UNDERSTANDING as any;
    if (!pu) {
      throw new Error("缺少上游 Skill1(Product Understanding)的输出");
    }

    // 平台 / 视频类型从原始输入读取(带默认值,与 Skill1 输入契约一致),
    // 据此注入平台时长约束,用于时长决策。
    const input = (ctx.runInput ?? {}) as any;
    const platformId = typeof input.platform === "string" ? input.platform : "douyin";
    const videoTypeId =
      typeof input.videoType === "string" ? input.videoType : "spoken_grass";
    const platform = getPlatform(platformId);
    const videoType = getVideoType(videoTypeId);

    // 针对特定视频类型的额外创意指令(注入到"视频类型"段,强约束创意走向)。
    // 搞笑短剧:必须围绕产品卖点设计一个真正好笑的短剧,而不是普通口播加段子。
    const videoTypeDirective =
      videoTypeId === "funny_drama"
        ? `\n【搞笑短剧专项要求(最高优先级)】
- 这是一支「搞笑短剧」,核心目标是让人发笑并看完,但笑点必须服务于带货:
- 先从产品的核心卖点/亮点里挑 1 个最有戏剧张力的点,把它设计成剧情的「冲突 → 反转 → 解决」主线;
- 用夸张、反差、误会、扮演、突如其来的转折等喜剧手法制造笑点;产品要作为「化解尴尬/扭转局面」的关键道具自然出现,而不是硬贴广告;
- 人物对白(voiceover)要口语、有梗、有节奏感,像真人短剧而非念广告词;包袱前置,3 秒内入戏;
- 结尾在笑点高潮处自然带出产品卖点与 CTA,让观众"笑完还记得这个产品好在哪"。`
        : "";

    // 语种 / 时长:用户在表单选定,强约束。
    const language = getLanguage(
      typeof input.language === "string" ? input.language : undefined
    );
    const duration = normalizeDuration(input.duration); // 15 | 30
    const durationGuide =
      duration === 30
        ? "请把分镜安排成「前约 15 秒 + 后约 15 秒」两个部分(便于后续分两段生成),两部分各自时长之和都约为 15 秒;"
        : "一次性单段叙事,无需为分段预留;";

    const productImageUrl =
      typeof input.productImageUrl === "string" ? input.productImageUrl : "";
    const imageBlock = productImageUrl
      ? `\n== 产品参考图 ==\n产品图片 URL:${productImageUrl}\n凡是展示产品主体/特写的分镜:1) productShot 置为 true;2) 在该镜 visual 文本中原样粘贴 @${productImageUrl}(完整 URL,前加 @)。其余非产品镜 productShot 置 false 且不要加该标记。这用于后续严格按参考图还原产品,保证一致性。\n`
      : "\n(本次无产品参考图:所有分镜 productShot 置 false,visual 不加 @URL 标记)\n";

    const userPrompt = `承接以下上游决策,产出一支广告短视频的分镜脚本。

== 上游决策(Skill1 输出,必须严格承接,不要另选方向)==
${JSON.stringify(pu, null, 2)}

== 投放平台约束 ==
平台:${platform?.label ?? platformId}
时长建议:${platform?.durationHint ?? "15-30s"}
内容惯例:${platform?.contentNorms?.join(";") ?? ""}

== 视频类型 ==
${videoType?.label ?? videoTypeId}:${videoType?.strengths?.join(";") ?? ""}${videoTypeDirective}

== 目标语种(强约束)==
${language.label}(片中台词/口播/配音与字幕的语言:${language.speak})

== 视频时长(用户指定,强约束)==
${duration} 秒
${imageBlock}
要求:
1. 直接采用上游 recommendedDirection 作为本片方向,标题/钩子/CTA 都围绕它展开,不要另选其它方向;
2. 视频总时长 durationSec 必须严格等于 ${duration} 秒(用户指定,不得自行更改);${durationGuide}在 durationRationale 说明如何在该时长内铺排节奏;
3. 把总时长拆成 3-8 个分镜,各镜 durationSec 之和必须等于 ${duration};
4. 用上游 platformStrategy.hookGuidance 设计前 3 秒 hook;应用 videoTypeStrategy.formatNotes 与 recommendedDirection.executionHints;
5. 每个分镜的 visual 要具体到可直接作为视频生成模型提示词;并标注运镜/旁白/音乐;成片不要任何屏幕字幕/花字;
6. 遵守上游归类的合规红线,不得出现夸大或违规表述;
7. 产品展示镜:productShot=true 且 visual 内含 @<产品图片URL>(见上"产品参考图");无参考图时全部 productShot=false;
8. 语言:每个分镜的 voiceover(台词/旁白/口播)必须用${language.speak}撰写;visual 等其它字段仍用中文。

只返回一个 JSON 对象,不要包含任何额外说明文字。JSON 字段结构如下:
{
  "chosenDirection": "string",
  "title": "string",
  "durationSec": number,
  "durationRationale": "string",
  "aspectRatio": "string",
  "hook": "string",
  "scenes": [
    { "index": number, "durationSec": number, "shotType": "string", "visual": "string",
      "productShot": boolean, "cameraMovement": "string", "voiceover": "string",
      "bgm": "string" }
  ],
  "cta": "string",
  "taglines": ["string"]
}`;

    const { data, meta } = await completeJson({
      schema: VideoScript,
      system: SYSTEM_PROMPT,
      user: userPrompt,
      temperature: 0.6,
    });

    // 时长是强约束:无论模型给出什么,都覆盖为用户选定的 15 / 30 秒,
    // 下游 planSegments 据此决定分段数(15→单段、30→两段)。
    const output = { ...data, durationSec: duration, language: language.id };

    return { output, meta: { ...meta, promptVersion: PROMPT_VERSION } };
  },
};
