import type { CartItem } from "@/types/cart";

export type CartReadError = { message: string; statusCode?: number };

export type CartState = {
  kind: "account" | "guest";
  items: CartItem[];
  error: CartReadError | null;
  isPending: boolean;
  isError: boolean;
  refetch: () => Promise<void>;
};

export type CartOperations = {
  add: (productId: number) => Promise<void>;
  update: (itemId: number, quantity: number) => Promise<void>;
  remove: (itemId: number) => Promise<void>;
  clear: () => Promise<void>;
};
