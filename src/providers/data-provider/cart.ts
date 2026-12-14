"use client";

import { apiFetch } from "@/lib/api-client";
import type { BaseRecord, DataProvider, GetListParams, GetListResponse } from "@refinedev/core";
import type { CartTransferRequest, CartTransferResult } from "@/types/cart";
import { createSharedMethods } from "./shared";

const requestOptions = { cache: "no-store" } as const;
const cartMethods = createSharedMethods(requestOptions);

export async function transferGuestCart(request: CartTransferRequest) {
  const { data } = await cartMethods.custom<CartTransferResult, unknown, CartTransferRequest>({
    url: "/cart/transfer",
    method: "post",
    payload: request,
  });
  return data;
}

export const cartDataProvider = {
  ...cartMethods,
  getList: async <TData extends BaseRecord = BaseRecord>(
    _params: GetListParams,
  ): Promise<GetListResponse<TData>> => {
    const { items } = await apiFetch<{ items: TData[] }>("/cart", requestOptions);
    return { data: items, total: items.length };
  },
} satisfies DataProvider;
