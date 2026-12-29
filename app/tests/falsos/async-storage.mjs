export const disco = new Map();
export default {
  getItem: async (k) => disco.get(k) ?? null,
  setItem: async (k, v) => void disco.set(k, v),
  removeItem: async (k) => void disco.delete(k),
};
