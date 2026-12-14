"use client";

import { useTranslate } from "@refinedev/core";
import { Space } from "antd";
import Link from "next/link";
import { useLocale } from "@/hooks/use-locale";
import { API_URL } from "@/lib/api-client";
import type { OrderItemDetail } from "@/types/order";
import { CART_ITEMS_PAGE_SIZE, CartItems } from "../cart/components/cart-items";

export function useOrderPriceFormat() {
  const locale = useLocale();
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function OrderItems({ items, previewHref }: { items: OrderItemDetail[]; previewHref?: string }) {
  const translate = useTranslate();
  const priceFormat = useOrderPriceFormat();
  const visibleItems = previewHref ? items.slice(0, CART_ITEMS_PAGE_SIZE) : items;

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <CartItems pageParam={previewHref ? undefined : "orderItemsPage"} editable={false} items={visibleItems.map((item) => {
        const { name, pictureKey } = item.productSnapshot.product;
        return {
          id: item.id,
          name,
          quantity: item.quantity,
          price: priceFormat.format(Number(item.finalUnitPrice)),
          imageUrl: pictureKey
            ? API_URL.replace(/\/+$/, "") + "/catalog/media/" + pictureKey.split("/").map(encodeURIComponent).join("/")
            : undefined,
        };
      })} />
      {previewHref && (
        <Space>
          {items.length > CART_ITEMS_PAGE_SIZE && <span aria-hidden="true">…</span>}
          <Link href={previewHref}>{translate("orders.openDetails")}</Link>
        </Space>
      )}
    </Space>
  );
}
