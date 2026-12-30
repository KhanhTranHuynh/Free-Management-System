const env = import.meta.env as unknown as Record<string, string | undefined>;
const read = (k: string) => (env[k] || "").trim();

export const ACCESS_KEY = read("VITE_ACCESS_KEY");
export const SHOP_NAME = read("VITE_SHOP_NAME") || "Sohee Nails";
export const SHOP_INFO = read("VITE_SHOP_INFO").replace(/\|/g, "\n");
export const BANK_ACC = read("VITE_BANK_ACC").replace(/\s/g, "");
export const BANK_NAME = read("VITE_BANK_NAME").toUpperCase();
