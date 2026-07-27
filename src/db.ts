import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Prisma 自带连接池(默认 num_physical_cpus * 2 + 1)。
// 用全局单例避免开发时热重载/多次 import 反复 new 出连接,打满数据库连接数。
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "production" ? ["warn", "error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// 进程退出时断开,避免连接泄漏
async function shutdown() {
  await prisma.$disconnect();
}
process.once("beforeExit", shutdown);
process.once("SIGINT", async () => {
  await shutdown();
  process.exit(0);
});
process.once("SIGTERM", async () => {
  await shutdown();
  process.exit(0);
});
