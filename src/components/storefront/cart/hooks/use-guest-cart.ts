"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api-client";
import { getCurrentCatalogStock } from "@/providers/data-provider/catalog";
import { catalogElements } from "@/providers/storefront-resources";
import type { CartOperations, CartReadError, CartState } from "../contracts";
import {
  guestCartKey, guestCartLimit, isCartInteger, migrateGuestCart, newGuestId, readGuestCart,
  subscribeToGuestCartWrites, withGuestCartLock, writeGuestCart, type GuestCart, type GuestLine,
} from "../guest-cart-storage";

type GuestCartSnapshot = { state: GuestCart | undefined; error: CartReadError | null };

const initialSnapshot: GuestCartSnapshot = { state: undefined, error: null };
const getServerSnapshot = () => initialSnapshot;

function createGuestCartSnapshotStore() {
  let snapshot = initialSnapshot;
  const changes = new EventTarget();

  function publish(next: GuestCartSnapshot) {
    snapshot = next;
    changes.dispatchEvent(new Event("change"));
  }

  async function refetch() {
    try {
      await migrateGuestCart();
      publish({ state: readGuestCart(), error: null });
    } catch (failure) {
      publish({
        state: snapshot.state,
        error: { message: failure instanceof Error ? failure.message : "Could not read guest cart" },
      });
    }
  }

  function subscribe(onChange: () => void) {
    function onStorage(event: StorageEvent) {
      if (event.key === guestCartKey || event.key === null) void refetch();
    }

    changes.addEventListener("change", onChange);
    const unsubscribe = subscribeToGuestCartWrites((state) => publish({ state, error: null }));
    window.addEventListener("storage", onStorage);

    return () => {
      changes.removeEventListener("change", onChange);
      unsubscribe();
      window.removeEventListener("storage", onStorage);
    };
  }

  return { subscribe, getSnapshot: () => snapshot, refetch };
}

export function useGuestCartSnapshot() {
  const [store] = useState(createGuestCartSnapshotStore);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);

  useEffect(() => {
    void store.refetch();
  }, [store]);

  return { ...snapshot, refetch: store.refetch };
}

export function useGuestCart(snapshot: ReturnType<typeof useGuestCartSnapshot>): CartState {
  return toGuestCartState(snapshot);
}

function toGuestCartState({ state, error, refetch }: ReturnType<typeof useGuestCartSnapshot>): CartState {
  return {
    kind: "guest",
    items: (state?.items ?? []).map(({ id, productId, quantity, sort, createdAt, updatedAt }) => ({
      id,
      catalogElementId: productId,
      quantity,
      sort,
      createdAt,
      updatedAt,
    })),
    error,
    isPending: !state && !error,
    isError: error !== null,
    refetch,
  };
}

export function useGuestCartOperations(ownerId: number | undefined): CartOperations {
  async function setQuantity(
    productId: number,
    quantityFor: (previous?: GuestLine) => number,
    itemId?: number,
  ) {
    if (!isCartInteger(productId)) throw new ApiError("Invalid product ID", 400, null);
    const product = await getCurrentCatalogStock(catalogElements.name, productId);
    if (!product.active) throw new ApiError("Product unavailable", 404, null);

    return withGuestCartLock(() => {
      const current = readGuestCart();
      const previous = current.items.find((item) => itemId === undefined ? item.productId === productId : item.id === itemId);
      if (itemId !== undefined && !previous) return;
      const quantity = quantityFor(previous);
      if (!isCartInteger(quantity)) throw new ApiError("Invalid cart quantity", 400, null);
      if (!previous && current.items.length >= guestCartLimit) throw new Error("Guest cart is full");
      if (product.totalStock < quantity) throw new ApiError("Insufficient stock", 409, null);

      const timestamp = new Date().toISOString();
      const next = previous
        ? { ...previous, quantity, updatedAt: quantity === previous.quantity ? previous.updatedAt : timestamp }
        : {
          id: newPositionId(current.items),
          productId,
          quantity,
          lineId: newGuestId(),
          sort: Math.max(-1, ...current.items.map(({ sort }) => sort)) + 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
      const items = previous
        ? current.items.map((item) => item === previous ? next : item)
        : [...current.items, next];
      writeGuestCart({ ...current, items });
    });
  }

  return {
    add: (productId) => setQuantity(productId, (previous) => (previous?.quantity ?? 0) + 1),
    update: async (itemId, quantity) => {
      const item = readGuestCart().items.find(({ id }) => id === itemId);
      if (item) await setQuantity(item.productId, () => quantity, itemId);
    },
    remove: (itemId) => withGuestCartLock(() => {
      const current = readGuestCart();
      writeGuestCart({ ...current, items: current.items.filter((item) => item.id !== itemId) });
    }),
    clear: () => withGuestCartLock(() => {
      const current = readGuestCart();
      if (ownerId && current.transfer) throw new Error("Guest cart transfer is pending");
      writeGuestCart({ ...current, items: [] });
    }),
  };
}

function newPositionId(items: GuestLine[]): number {
  const random = new Uint32Array(1);
  do {
    crypto.getRandomValues(random);
  } while (!isCartInteger(random[0]) || items.some(({ id }) => id === random[0]));
  return random[0];
}
