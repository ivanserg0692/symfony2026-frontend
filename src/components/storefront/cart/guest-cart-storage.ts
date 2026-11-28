import type { CartItem, CartTransferMode } from "@/types/cart";

export const guestCartKey = "storefront.guest-cart.v1";
export const guestCartLimit = 100;

type GuestTransferLine = { productId: number; quantity: number; lineId: string };
export type GuestLine = GuestTransferLine & Pick<CartItem, "id" | "sort" | "createdAt" | "updatedAt">;
export type GuestTransfer = { operationId: string; ownerId: number; mode: CartTransferMode; items: GuestTransferLine[] };
export type GuestCart = { items: GuestLine[]; transfer?: GuestTransfer };
type StoredGuestCart = { items: GuestTransferLine[]; transfer?: GuestTransfer };

export function newGuestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function isCartInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function isGuestTransferLine(value: unknown): value is GuestTransferLine {
  return typeof value === "object" && value !== null &&
    "productId" in value && isCartInteger(value.productId) &&
    "quantity" in value && isCartInteger(value.quantity) &&
    "lineId" in value && typeof value.lineId === "string" && value.lineId.length > 0;
}

function isLineList(value: unknown): value is GuestTransferLine[] {
  return Array.isArray(value) && value.length <= guestCartLimit && value.every(isGuestTransferLine) &&
    new Set(value.map(({ productId }) => productId)).size === value.length;
}

function isGuestTransfer(value: unknown): value is GuestTransfer {
  return typeof value === "object" && value !== null &&
    "operationId" in value && typeof value.operationId === "string" &&
    "ownerId" in value && isCartInteger(value.ownerId) &&
    "mode" in value && (value.mode === "merge" || value.mode === "replace") &&
    "items" in value && isLineList(value.items) && value.items.length > 0;
}

function readStoredGuestCart(): StoredGuestCart {
  const raw = window.localStorage.getItem(guestCartKey);
  if (raw === null) return { items: [] };

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { items: [] };
  }
  if (typeof value !== "object" || value === null || !("items" in value) || !isLineList(value.items)) {
    return { items: [] };
  }

  return {
    items: value.items,
    transfer: "transfer" in value && isGuestTransfer(value.transfer) ? value.transfer : undefined,
  };
}

function hasPositionFields(line: GuestTransferLine): line is GuestLine {
  return "id" in line && isCartInteger(line.id) &&
    "sort" in line && typeof line.sort === "number" && Number.isSafeInteger(line.sort) && line.sort >= 0 &&
    "createdAt" in line && typeof line.createdAt === "string" && Number.isFinite(Date.parse(line.createdAt)) &&
    "updatedAt" in line && typeof line.updatedAt === "string" && Number.isFinite(Date.parse(line.updatedAt));
}

function hasPositionMetadata(cart: StoredGuestCart): cart is GuestCart {
  return cart.items.every(hasPositionFields) && new Set(cart.items.map(({ id }) => id)).size === cart.items.length;
}

function addPositionMetadata(cart: StoredGuestCart): GuestCart {
  const timestamp = new Date().toISOString();
  const reservedIds = new Set(cart.items.filter(hasPositionFields).map(({ id }) => id));
  const usedIds = new Set<number>();
  let nextId = 1;
  return {
    ...cart,
    items: cart.items.map((line, index) => {
      if (hasPositionFields(line) && !usedIds.has(line.id)) {
        usedIds.add(line.id);
        return line;
      }

      while (reservedIds.has(nextId)) nextId++;
      return {
        ...line,
        id: nextId++,
        sort: index,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    }),
  };
}

export function readGuestCart(): GuestCart {
  const cart = readStoredGuestCart();
  return hasPositionMetadata(cart) ? cart : addPositionMetadata(cart);
}

export async function migrateGuestCart(): Promise<void> {
  if (hasPositionMetadata(readStoredGuestCart())) return;
  await withGuestCartLock(() => {
    const cart = readStoredGuestCart();
    if (!hasPositionMetadata(cart)) writeGuestCart(addPositionMetadata(cart));
  });
}

// Serialize storage writes between tabs where the browser provides Web Locks.
export function withGuestCartLock<T>(action: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(guestCartKey, action) : Promise.resolve().then(action);
}

// The browser storage event only reaches other documents.
const guestCartWrites = new EventTarget();

export function subscribeToGuestCartWrites(listener: (cart: GuestCart) => void): () => void {
  const onWrite = (event: Event) => listener((event as CustomEvent<GuestCart>).detail);
  guestCartWrites.addEventListener("write", onWrite);
  return () => guestCartWrites.removeEventListener("write", onWrite);
}

export function writeGuestCart(cart: GuestCart): void {
  if (cart.items.length || cart.transfer) {
    window.localStorage.setItem(guestCartKey, JSON.stringify(cart));
  } else {
    window.localStorage.removeItem(guestCartKey);
  }
  guestCartWrites.dispatchEvent(new CustomEvent<GuestCart>("write", { detail: cart }));
}
