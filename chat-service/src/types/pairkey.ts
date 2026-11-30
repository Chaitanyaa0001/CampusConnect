// One DM thread per pair of users: the key is the two ids, sorted, so (a, b) and (b, a) match.
export const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);