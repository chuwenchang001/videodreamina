// ── Evaluation Rules(很重要):判断每个创意方向好坏、并据此选出最优 ──────────
// 注入 prompt,要求 AI 用统一的五维量表为每个候选方向打分,再按总分与 tie-break
// 选出 recommendedDirection。统一量表 = 跨方向/跨次调用可比、可解释。

export const EVALUATION_RULES = `评估量表(每个候选方向都必须按此打分,每维 1–5 分):

- platformFit(平台契合度):多大程度符合该平台调性、算法偏好与用户预期。
    5=完全原生、踩中算法;3=可用但不出彩;1=与平台明显冲突。
- audienceResonance(人群共鸣):能否击中目标人群的真实痛点/情绪/身份认同。
    5=强共鸣直戳;3=泛泛相关;1=人群错位。
- productFit(卖点承载):能否清晰有力地承载核心卖点与解决的痛点。
    5=卖点自然且突出;3=能带到;1=卖点被淹没或牵强。
- feasibility(制作可执行性):在给定视频类型与短视频体量内是否好拍、可落地。
    5=简单可批量;3=中等;1=成本高/难实现。
- differentiation(差异化/记忆点):是否有别于同类常规打法、有记忆钩子。
    5=新颖强记忆;3=常规;1=同质化。

打分与决策要求:
1. totalScore = 五维之和(5–25),必须等于五项相加。
2. 至少产出 2 个、至多 4 个候选方向;creativeDirections 按 totalScore 从高到低排序。
3. recommended=true 只能有且仅有一个 —— 即排序后的最优方向;其总分写入 recommendedDirection.expectedTotalScore。
4. Tie-break:总分差 ≤1 时,先比 feasibility,再比 differentiation。
5. 若所有方向总分都偏低(最高 <16),仍选相对最优,并在 whyBest 中说明局限与可补强点。`;
