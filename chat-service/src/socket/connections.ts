// How many sockets (tabs/devices) each user has open ON THIS REPLICA.
// It stops one account from opening thousands of connections.
const counts = new Map<string, number>();

export const tryAcquire = (userId: string, max: number): boolean => {
  const n = counts.get(userId) ?? 0;
  if (n >= max) return false;
  counts.set(userId, n + 1);
  return true;
};

export const release = (userId: string) => {
  const n = (counts.get(userId) ?? 1) - 1;
  if (n <= 0) counts.delete(userId);
  else counts.set(userId, n);
};