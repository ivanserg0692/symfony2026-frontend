"use client";

import { useTranslate } from "@refinedev/core";
import { Button, InputNumber, Pagination } from "antd";
import ruRU from "antd/locale/ru_RU";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "@/hooks/use-locale";
import { getLocalizedPath } from "@/lib/i18n";
import type { CartItem } from "@/types/cart";
import type { CatalogElementDetail, CatalogPicture as Picture } from "@/types/catalog";
import { CatalogPicture, PictureAttribution } from "../../catalog-picture";
import { effectiveCatalogPrice, formatCatalogAmount } from "../../catalog/price";
import type { useCartActions } from "../hooks/use-cart";

const PAGE_SIZE = 10;

export function useCartQuantityDrafts(items: CartItem[]) {
  const [values, setValues] = useState<Partial<Record<number, number | null>>>({});

  function set(id: number, quantity: number | null | undefined) {
    setValues((previous) => {
      const next = { ...previous };
      if (quantity === undefined) delete next[id];
      else next[id] = quantity;
      return next;
    });
  }

  return {
    quantity: (item: CartItem) => {
      const draft = values[item.id];
      return draft === undefined ? item.quantity : draft;
    },
    set,
    hasUnsaved: items.some((item) => values[item.id] !== undefined && values[item.id] !== item.quantity),
  };
}

type EditableCartItems = {
  editable?: true;
  items: CartItem[];
  products: Record<number, CatalogElementDetail>;
  loading: boolean;
  actions: Pick<ReturnType<typeof useCartActions>, "busy" | "update" | "remove">;
  drafts: ReturnType<typeof useCartQuantityDrafts>;
  quantityIdPrefix?: string;
  keepFailedDraft?: boolean;
};

type ReadOnlyCartItems = {
  editable: false;
  items: { id: number; name: string; quantity: number; price: string; imageUrl?: string }[];
};

function useCartItemsPage(pageParam: string, lastPage: number) {
  const rawPage = useSearchParams().get(pageParam);
  const requestedPage = rawPage !== null && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : 1;
  const currentPage = Number.isSafeInteger(requestedPage) ? Math.min(requestedPage, lastPage) : 1;
  const canonicalPage = currentPage === 1 ? null : String(currentPage);

  useEffect(() => {
    if (canonicalPage === rawPage) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(pageParam) !== rawPage) return;
    setPageParam(url, pageParam, canonicalPage);
    window.history.replaceState(null, "", url);
  }, [pageParam, rawPage, canonicalPage]);

  function changePage(page: number) {
    const url = new URL(window.location.href);
    const nextPage = page === 1 ? null : String(page);
    if (url.searchParams.get(pageParam) === nextPage) return;
    setPageParam(url, pageParam, nextPage);
    window.history.pushState(null, "", url);
  }

  return { currentPage, changePage };
}

function setPageParam(url: URL, pageParam: string, value: string | null) {
  if (value === null) url.searchParams.delete(pageParam);
  else url.searchParams.set(pageParam, value);
}

export function CartItems(props: { pageParam: string } & (EditableCartItems | ReadOnlyCartItems)) {
  const { items, pageParam } = props;
  const translate = useTranslate();
  const locale = useLocale();
  const lastPage = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const { currentPage, changePage } = useCartItemsPage(pageParam, lastPage);

  const firstItem = (currentPage - 1) * PAGE_SIZE;

  return (
    <div className="storefront-cart__list">
      <ul className="storefront-cart__items">
        {props.editable === false
          ? props.items.slice(firstItem, firstItem + PAGE_SIZE).map((item) => (
            <CartRow key={item.id} name={item.name} price={item.price} picture={null} imageUrl={item.imageUrl}>
              <span className="storefront-cart__quantity">{translate("checkout.quantity", { count: item.quantity })}</span>
            </CartRow>
          ))
          : props.items.slice(firstItem, firstItem + PAGE_SIZE).map((item) => (
            <EditableCartRow key={item.id} item={item} product={props.products[item.catalogElementId]}
              loading={props.loading} quantityIdPrefix={props.quantityIdPrefix ?? "cart-quantity"} busy={props.actions.busy}
              quantity={props.drafts.quantity(item)}
              onChange={(quantity) => props.drafts.set(item.id, quantity === item.quantity ? undefined : quantity)}
              onSave={async (quantity) => {
                const saved = await props.actions.update(item.id, quantity);
                if (saved || !props.keepFailedDraft) props.drafts.set(item.id, undefined);
              }}
              onRemove={async () => {
                if (await props.actions.remove(item.id)) props.drafts.set(item.id, undefined);
              }} />
          ))}
      </ul>
      {lastPage > 1 && (
        <nav aria-label={translate("cart.pagination")}>
          <Pagination current={currentPage} pageSize={PAGE_SIZE} total={items.length}
            showSizeChanger={false} showLessItems locale={locale === "ru" ? ruRU.Pagination : undefined}
            onChange={changePage} />
        </nav>
      )}
    </div>
  );
}

function EditableCartRow({ item, product, loading, quantity, quantityIdPrefix, busy, onChange, onSave, onRemove }: {
  item: CartItem;
  product?: CatalogElementDetail;
  loading: boolean;
  quantity: number | null;
  quantityIdPrefix: string;
  busy: boolean;
  onChange: (quantity: number | null) => void;
  onSave: (quantity: number) => Promise<void>;
  onRemove: () => void;
}) {
  const translate = useTranslate();
  const locale = useLocale();
  const quantityId = `${quantityIdPrefix}-${item.id}`;
  const active = product?.active === true;
  const name = product?.name || translate("cart.productNumber", { id: item.catalogElementId });
  const price = active ? effectiveCatalogPrice(product.productPrices) : null;
  const canSave = quantity !== null && Number.isSafeInteger(quantity) && quantity > 0 && quantity !== item.quantity;
  const availability = !active ? "cart.unavailable" : product.totalStock < item.quantity ? "cart.insufficientStock" : undefined;

  return (
    <CartRow name={name} picture={product?.picture ?? null}
      href={active ? getLocalizedPath(locale, "/product/" + product.id) : undefined}
      price={!loading && price ? formatCatalogAmount(locale, price.amount, price.currency) : undefined}
      note={!loading && (availability || !price) ? translate(availability ?? "shop.priceUnavailable") : undefined}>
      <form className="storefront-cart__quantity" onSubmit={async (event) => {
        event.preventDefault();
        if (!canSave || busy) return;
        await onSave(quantity);
      }}>
        <label htmlFor={quantityId}>{translate("cart.quantity")}</label>
        <div className="storefront-cart__controls">
          <InputNumber id={quantityId} min={1} precision={0} value={quantity}
            disabled={busy || loading || !active || product.totalStock <= 0} onChange={onChange} />
          <Button htmlType="submit" disabled={busy || !active || product.totalStock <= 0 || !canSave}>{translate("cart.save")}</Button>
        </div>
      </form>
      <Button className="storefront-cart__remove" danger type="text" disabled={busy} onClick={onRemove}>{translate("cart.remove")}</Button>
    </CartRow>
  );
}

function CartRow({ name, picture, imageUrl, href, price, note, children }: {
  name: string;
  picture: Picture | null;
  imageUrl?: string;
  href?: string;
  price?: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <li className="storefront-cart__item">
      <div className="storefront-cart__photo">
        <CatalogPicture picture={picture} name={name} imageUrl={imageUrl} />
      </div>
      <div className="storefront-cart__product">
        <h3>{href ? <Link href={href}>{name}</Link> : name}</h3>
        {price && <p>{price}</p>}
        {note && <p className="storefront-cart__note">{note}</p>}
        <PictureAttribution picture={picture} />
      </div>
      {children}
    </li>
  );
}
