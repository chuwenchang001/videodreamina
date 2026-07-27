-- 充值幂等键:同一笔支付(如 Stripe checkout session id)只入账一次。
ALTER TABLE "CreditTransaction" ADD COLUMN "topUpRef" TEXT;

-- 唯一约束兜底 webhook 重发 / 并发,保证 credits 不被重复发放。
CREATE UNIQUE INDEX "CreditTransaction_topUpRef_key" ON "CreditTransaction"("topUpRef");
