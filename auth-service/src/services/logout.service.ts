import { prisma } from "../lib/prisma.js";
import { hashToken } from "../utils/hashPass.js";

export const logoutService = async (refreshToken: string) => {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(refreshToken) } });
};