"use client";

import { ShoppingCartOutlined } from "@ant-design/icons";
import { useTranslate } from "@refinedev/core";
import { Alert, Button, Card, Collapse, Popconfirm, Result, Skeleton } from "antd";
import Link from "next/link";
import { useLocale } from "@/hooks/use-locale";
import { getLocalizedPath } from "@/lib/i18n";
import { loginWithReturn } from "@/lib/login-return";
import { formatCatalogAmount } from "../../catalog/price";
import { cartEstimate } from "../cart-estimate";
import { useCartSession } from "../cart-provider";
import type { CartState } from "../contracts";
import { CartItems, useCartQuantityDrafts } from "./cart-items";
import { CartTransfer, CartTransferStatus } from "./cart-transfer";
import { useCartActions, useCartProducts } from "../hooks/use-cart";

const cartPageParams = {
  account: "cartPage",
  guest: "guestCartPage",
} satisfies Record<CartState["kind"], string>;

export function StorefrontCart() {
  const translate = useTranslate();
  const locale = useLocale();
  const { ownerId, checkingIdentity } = useCartSession();
  const login = loginWithReturn(locale, getLocalizedPath(locale, "/cart"));

  return (
    <>
      <h1>{translate("storefront.cart")}</h1>
      {checkingIdentity ? <Skeleton active /> : (
        <CartContents key={ownerId ?? "guest"} login={login} />
      )}
    </>
  );
}

function SignInRequired({ login }: { login: string }) {
  const translate = useTranslate();

  return (
    <Result className="storefront-cart__state" icon={<ShoppingCartOutlined />} title={translate("cart.signInRequired")}
      extra={<Button type="primary" href={login}>{translate("auth.actions.login")}</Button>} />
  );
}

function CartContents({ login }: { login: string }) {
  const translate = useTranslate();
  const locale = useLocale();
  const { cart, ownerId, guestCart } = useCartSession();
  const guestItems = guestCart.items;
  const actions = useCartActions();
  const items = cart.items;
  const drafts = useCartQuantityDrafts(items);
  const details = useCartProducts(items);
  const products = details.data?.data.products ?? {};
  const estimate = cartEstimate(items, products);

  if (cart.error?.statusCode === 401 || actions.error === "cart.signInRequired") {
    return <SignInRequired login={login} />;
  }
  if (cart.isPending) return <Skeleton active />;
  if (cart.isError) return (
    <Alert type="error" showIcon message={translate("cart.loadError")}
      action={<Button onClick={() => void cart.refetch()}>{translate("storefront.retry")}</Button>} />
  );

  const catalogPath = getLocalizedPath(locale, "/catalog");
  const currentCart = items.length === 0 ? (
    <Result className="storefront-cart__state" icon={<ShoppingCartOutlined />} title={translate("cart.empty")}
      extra={<Button type="primary" href={catalogPath}>{translate("storefront.toCatalog")}</Button>} />
  ) : (
    <>
      {actions.error && <Alert type="error" showIcon message={translate(actions.error)} />}
      {details.data?.data.hasLookupError && (
        <Alert type="warning" showIcon message={translate("cart.productLookupError")}
          action={<Button loading={details.isFetching} onClick={() => void details.refetch()}>{translate("storefront.retry")}</Button>} />
      )}
      <div className="storefront-cart">
        <CartItems pageParam={cartPageParams[cart.kind]}
          items={items} products={products} loading={details.isPending} actions={actions} drafts={drafts} />
        <aside aria-labelledby="cart-total">
          <Card>
            <h2 id="cart-total">{translate("cart.estimate")}</h2>
            {details.isPending ? <Skeleton active paragraph={false} /> : (
              <>
                {estimate.amounts.size > 0 && (
                  <ul className="storefront-cart__totals">
                    {Array.from(estimate.amounts, ([currency, amount]) => (
                      <li key={currency}>{formatCatalogAmount(locale, amount, currency)}</li>
                    ))}
                  </ul>
                )}
                {estimate.incomplete && (
                  <p>{translate(estimate.amounts.size ? "cart.partialTotal" : "cart.noTotal")}</p>
                )}
              </>
            )}
            <p className="storefront-cart__note">{translate("cart.estimateNote")}</p>
            <div className="storefront-cart__summary-actions">
              <Button type="primary" href={getLocalizedPath(locale, "/checkout")}>
                {translate("checkout.open")}
              </Button>
              <Link href={catalogPath}>{translate("storefront.toCatalog")}</Link>
            </div>
          </Card>
        </aside>
      </div>
      <ClearCartButton clear={actions.clear} disabled={actions.busy} />
    </>
  );

  return (
    <>
      {ownerId && <CartTransferStatus />}
      {ownerId && guestItems.length > 0 ? (
        <Collapse defaultActiveKey={["current"]} items={[
          {
            key: "guest",
            label: translate("cart.guestSection", { count: guestItems.length }),
            children: (
              <>
                <GuestCartItems cart={guestCart} />
                <CartTransfer />
              </>
            ),
          },
          {
            key: "current",
            label: translate("cart.currentSection", { count: items.length }),
            children: <div className="storefront-cart__section">{currentCart}</div>,
          },
        ]} />
      ) : (
        <>
          {ownerId && <CartTransfer />}
          {currentCart}
        </>
      )}
    </>
  );
}

function GuestCartItems({ cart }: { cart: CartState }) {
  const translate = useTranslate();
  const { transfer } = useCartSession();
  const actions = useCartActions("guest");
  const { items } = cart;
  const drafts = useCartQuantityDrafts(items);
  const details = useCartProducts(items);
  const products = details.data?.data.products ?? {};

  return (
    <div className="storefront-cart__section">
      {actions.error && <Alert type="error" showIcon message={translate(actions.error)} />}
      {details.data?.data.hasLookupError && (
        <Alert type="warning" showIcon message={translate("cart.productLookupError")}
          action={<Button loading={details.isFetching} onClick={() => void details.refetch()}>{translate("storefront.retry")}</Button>} />
      )}
      <CartItems pageParam={cartPageParams[cart.kind]} items={items} products={products} loading={details.isPending} actions={actions} drafts={drafts}
        quantityIdPrefix="guest-cart-quantity" />
      <ClearCartButton guest clear={actions.clear} disabled={actions.busy || !!transfer.pendingMode} />
    </div>
  );
}

function ClearCartButton({ clear, disabled, guest = false }: {
  clear: () => Promise<boolean>;
  disabled: boolean;
  guest?: boolean;
}) {
  const translate = useTranslate();
  const label = translate(guest ? "cart.clearGuest" : "cart.clear");

  return (
    <div className="storefront-cart__footer">
      <Popconfirm title={translate(guest ? "cart.clearGuestConfirm" : "cart.clearConfirm")} okText={label}
        cancelText={translate("cart.cancel")} onConfirm={clear} disabled={disabled}>
        <Button danger disabled={disabled}>{label}</Button>
      </Popconfirm>
    </div>
  );
}
