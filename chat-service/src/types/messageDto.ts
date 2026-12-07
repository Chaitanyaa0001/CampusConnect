import type { Prisma, RefType } from "../generated/prisma/client.js";

// What a message looks like to the client. Nothing internal is selected.
export const dmSelect = {
  id: true,
  senderId: true,
  text: true,
  clientMsgId: true,
  refType: true,
  refId: true,
  refTitle: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

export const publicSelect = {
  id: true,
  senderId: true,
  senderName: true,
  text: true,
  clientMsgId: true,
  createdAt: true,
} satisfies Prisma.PublicMessageSelect;

type DmRow = {
  id: string;
  senderId: string;
  text: string;
  clientMsgId: string;
  refType: RefType | null;
  refId: string | null;
  refTitle: string | null;
  createdAt: Date;
};

// toUserId is added so a client that sees the message knows which thread it belongs to
export const toDmDto = (m: DmRow, toUserId: string) => ({
  id: m.id,
  fromUserId: m.senderId,
  toUserId,
  text: m.text,
  clientMsgId: m.clientMsgId,
  ref: m.refType && m.refId ? { type: m.refType, id: m.refId, title: m.refTitle } : null,
  createdAt: m.createdAt,
});

type PublicRow = {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  clientMsgId: string;
  createdAt: Date;
};

export const toPublicDto = (m: PublicRow) => ({
  id: m.id,
  senderId: m.senderId,
  senderName: m.senderName,
  text: m.text,
  clientMsgId: m.clientMsgId,
  createdAt: m.createdAt,
});