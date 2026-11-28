"use client";

import { apiFetch } from "@/lib/api-client";
import type { BaseRecord, DataProvider, GetListParams, GetListResponse } from "@refinedev/core";
import type { CartTransferRequest, CartTransferResult } from "@/types/cart";
import { sharedMethods } from "./shared";

export async function transferGuestCart(request: CartTransferRequest) {
  const { data } = await sharedMethods.custom<CartTransferResult, unknown, CartTransferRequest>({
    url: "/cart/transfer",
    method: "post",
    payload: request,
  });
  return data;
}

export const cartDataProvider = {
  ...sharedMethods,
  getList: async <TData extends BaseRecord = BaseRecord>(
    _params: GetListParams,
  ): Promise<GetListResponse<TData>> => {
    const { items } = await apiFetch<{ items: TData[] }>("/cart");
    return { data: items, total: items.length };
  },
} satisfies DataProvider;
