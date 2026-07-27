// 计费(Credits)模块的可调参数。销售单价的真相在数据库 CreditPrice 表;
// 这里只放「表里查不到时的兜底默认」与「注册赠送额度」等运行期常量。

/** 新账号注册赠送的 Credits(首次创建任务时发放,可被充值/调整覆盖)。
 *  设 0 则不赠送。owner 可用环境变量 CREDITS_SIGNUP_GRANT 覆盖。 */
export const CREDITS_SIGNUP_GRANT = Number(process.env.CREDITS_SIGNUP_GRANT ?? 100);

/** 兜底销售单价(仅当 CreditPrice 表缺行时使用;正常以数据库为准)。 */
export const DEFAULT_CREDIT_PRICES = {
  IMAGE: 10, // 每张图片
  VIDEO_SECOND: 5, // 每秒视频
} as const;
