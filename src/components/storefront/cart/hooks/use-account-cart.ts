"use client";

import { useCreate, useCustomMutation, useDelete, useInvalidate, useList, useUpdate } from "@refinedev/core";
import type { ApiError } from "@/lib/api-client";
import { cartItems } from "@/providers/storefront-resources";
import type { AddCartItem, CartItem, UpdateCartItem } from "@/types/cart";
import type { CartOperations, CartState } from "../contracts";

export function useAccountCart(ownerId: number | undefined, checkingIdentity: boolean): CartState {
  const { query } = useList<CartItem>({
    resource: cartItems.name,
    pagination: { mode: "off" },
    meta: { ownerId },
    queryOptions: {
      enabled: !!ownerId && !checkingIdentity,
      // Refine otherwise displays the previous query's data while the new owner loads.
      placeholderData: undefined,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    },
    errorNotification: false,
  });

  return {
    kind: "account",
    items: query.data?.data ?? [],
    error: query.error,
    isPending: query.isPending,
    isError: query.isError,
    refetch: async () => {
      await query.refetch();
    },
  };
}

export function useAccountCartOperations(): CartOperations {
  const { mutateAsync: createItem } = useCreate<CartItem, ApiError, AddCartItem>();
  const { mutateAsync: updateItem } = useUpdate<CartItem, ApiError, UpdateCartItem>();
  const { mutateAsync: deleteItem } = useDelete<CartItem, ApiError>();
  const { mutateAsync: clearCart } = useCustomMutation<CartItem, ApiError, undefined>();
  const invalidate = useInvalidate();

  // Refresh the list once, after either a CRUD operation or clearing the cart.
  async function mutate(action: () => Promise<unknown>) {
    await action();
    await invalidate({
      resource: cartItems.name,
      invalidates: ["list"],
      invalidationOptions: { cancelRefetch: true },
    });
  }

  const notifications = { successNotification: false, errorNotification: false } as const;
  const itemMutation = { resource: cartItems.name, invalidates: [], ...notifications };
  return {
    add: (productId) => mutate(() => createItem({
      ...itemMutation, values: { productId, quantity: 1 },
    })),
    update: (id, quantity) => mutate(() => updateItem({
      ...itemMutation, id, values: { quantity },
    })),
    remove: (id) => mutate(() => deleteItem({ ...itemMutation, id })),
    clear: () => mutate(() => clearCart({
      ...notifications,
      dataProviderName: cartItems.meta.dataProviderName,
      url: "/cart",
      method: "delete",
      values: undefined,
    })),
  };
}
