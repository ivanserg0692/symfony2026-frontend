"use client";

/** Shared hooks for guest and account carts. */

import { useCustom, useDataProvider } from "@refinedev/core";
import { useState } from "react";
import { ApiError } from "@/lib/api-client";
import { catalogElements } from "@/providers/storefront-resources";
import type { CartItem } from "@/types/cart";
import type { CatalogElementDetail } from "@/types/catalog";
import { useCartSession } from "../cart-provider";
import { useAccountCartOperations } from "./use-account-cart";
import { useGuestCartOperations } from "./use-guest-cart";

export function useCartActions(target: "current" | "guest" = "current") {
  const { ownerId, checkingIdentity, busy, startMutation, finishMutation } = useCartSession();
  const accountOperations = useAccountCartOperations();
  const guestOperations = useGuestCartOperations(ownerId);
  const [error, setError] = useState<string>();
  const operations = ownerId && target === "current" ? accountOperations : guestOperations;

  async function run(action: () => Promise<void>) {
    if (checkingIdentity || !startMutation()) return false;
    setError(undefined);

    try {
      await action();
      return true;
    } catch (failure) {
      setError(cartError(failure));
      return false;
    } finally {
      finishMutation();
    }
  }

  return {
    busy,
    error,
    add: (productId: number) => run(() => operations.add(productId)),
    update: (id: number, quantity: number) => run(() => operations.update(id, quantity)),
    remove: (id: number) => run(() => operations.remove(id)),
    clear: () => run(operations.clear),
  };
}

function cartError(error: unknown) {
  const status = error instanceof ApiError ? error.statusCode : undefined;
  switch (status) {
    case 400: return "cart.invalidQuantity";
    case 401: return "cart.signInRequired";
    case 404: return "cart.unavailable";
    case 409: return "cart.stockConflict";
    default: return "cart.mutationError";
  }
}

export function useCartProducts(items: CartItem[]) {
  const catalog = useDataProvider()(catalogElements.meta.dataProviderName);
  const ids = Array.from(new Set(items.map((item) => item.catalogElementId))).sort((left, right) => left - right);

  return useCustom<{ products: Record<number, CatalogElementDetail>; hasLookupError: boolean }>({
    dataProviderName: catalogElements.meta.dataProviderName,
    url: `/${catalogElements.name}`,
    method: "get",
    meta: { ids },
    queryOptions: {
      gcTime: 0,
      refetchOnMount: false,
      enabled: ids.length > 0,
      queryFn: async () => {
        const results = await Promise.allSettled(ids.map((id) =>
          catalog.getOne<CatalogElementDetail>({ resource: catalogElements.name, id }),
        ));
        const products: Record<number, CatalogElementDetail> = {};
        let hasLookupError = false;
        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            products[ids[index]] = result.value.data;
          } else if (result.reason?.statusCode !== 404) {
            hasLookupError = true;
          }
        });
        return { data: { products, hasLookupError } };
      },
    },
    errorNotification: false,
  }).query;
}
