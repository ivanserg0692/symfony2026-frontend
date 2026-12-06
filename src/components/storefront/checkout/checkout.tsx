"use client";

import { ShoppingCartOutlined } from "@ant-design/icons";
import { useCustomMutation, useOne, useTranslate } from "@refinedev/core";
import { Alert, Button, Card, Flex, Result, Skeleton } from "antd";
import Link from "next/link";
import { useState } from "react";
import { useLocale } from "@/hooks/use-locale";
import { API_URL, ApiError } from "@/lib/api-client";
import { getLocalizedPath } from "@/lib/i18n";
import { loginWithReturn } from "@/lib/login-return";
import { orders } from "@/providers/storefront-resources";
import type { CreatedOrder, OrderDetail } from "@/types/order";
import { cartEstimate } from "../cart/cart-estimate";
import { useCartSession } from "../cart/cart-provider";
import { CartItems, useCartQuantityDrafts } from "../cart/components/cart-items";
import { useCartActions, useCartProducts } from "../cart/hooks/use-cart";
import { formatCatalogAmount } from "../catalog/price";

type CheckoutError = "signInRequired" | "cartChanged" | "rejected" | "unconfirmed";

export function StorefrontCheckout() {
  const translate = useTranslate();
  const { ownerId, checkingIdentity, guestCart } = useCartSession();

  return (
    <>
      <h1>{translate("checkout.title")}</h1>
      {ownerId ? <AccountCheckout key={ownerId} ownerId={ownerId} /> :
        checkingIdentity ? <Skeleton active /> :
        guestCart.items.length === 0 ? <EmptyCheckout /> : <CheckoutSignIn />}
    </>
  );
}

function EmptyCheckout() {
  const translate = useTranslate();
  const locale = useLocale();

  return (
    <Result className="storefront-cart__state" icon={<ShoppingCartOutlined />} title={translate("cart.empty")}
      extra={<Button type="primary" href={getLocalizedPath(locale, "/catalog")}>{translate("storefront.toCatalog")}</Button>} />
  );
}

function CheckoutSignIn() {
  const translate = useTranslate();
  const locale = useLocale();
  const cartPath = getLocalizedPath(locale, "/cart");

  return (
    <Result className="storefront-cart__state" icon={<ShoppingCartOutlined />} title={translate("checkout.signInRequired")}
      extra={<Button type="primary" href={loginWithReturn(locale, cartPath)}>{translate("auth.actions.login")}</Button>} />
  );
}

function AccountCheckout({ ownerId }: { ownerId: number }) {
  const translate = useTranslate();
  const locale = useLocale();
  const { cart, checkingIdentity, guestCart, busy, startMutation, finishMutation } = useCartSession();
  const actions = useCartActions();
  const drafts = useCartQuantityDrafts(cart.items);
  const details = useCartProducts(cart.items);
  const products = details.data?.data.products ?? {};
  const estimate = cartEstimate(cart.items, products);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrder>();
  const [error, setError] = useState<CheckoutError>();
  const [checkingCart, setCheckingCart] = useState(false);
  const { mutateAsync: createOrder, mutation } = useCustomMutation<CreatedOrder, ApiError, undefined>({
    mutationOptions: { retry: false },
  });
  const cartPath = getLocalizedPath(locale, "/cart");
  const lookupFailed = details.isError || details.data?.data.hasLookupError;
  const canSubmit = !drafts.hasUnsaved && !checkingIdentity && !checkingCart && !cart.isPending && !cart.isError &&
    cart.items.length > 0 && !details.isFetching && !details.isPending && !lookupFailed &&
    !estimate.incomplete && error !== "unconfirmed";

  async function submit() {
    if (!canSubmit || !startMutation()) return;
    setError(undefined);

    try {
      const { data } = await createOrder({
        dataProviderName: orders.meta.dataProviderName,
        url: "/" + orders.name,
        method: "post",
        values: undefined,
        successNotification: false,
        errorNotification: false,
      });
      setCreatedOrder(data);
      await cart.refetch();
    } catch (failure) {
      const status = failure instanceof ApiError ? failure.statusCode : undefined;
      if (status === 401) {
        setError("signInRequired");
      } else if (status === 400 || status === 404 || status === 409) {
        setError("cartChanged");
        await Promise.all([cart.refetch(), details.refetch()]);
      } else if (status === 403) {
        setError("rejected");
      } else {
        setError("unconfirmed");
      }
    } finally {
      finishMutation();
    }
  }

  async function checkCart() {
    setCheckingCart(true);
    try {
      await cart.refetch();
    } finally {
      setCheckingCart(false);
    }
  }

  if (checkingIdentity) return <Skeleton active />;
  if (createdOrder) return <CheckoutSuccess order={createdOrder} ownerId={ownerId} />;
  if (cart.error?.statusCode === 401 || error === "signInRequired" || actions.error === "cart.signInRequired") return <CheckoutSignIn />;

  return (
    <div className="storefront-cart__section">
      {error && (
        <Alert type={error === "cartChanged" ? "warning" : "error"} showIcon message={translate("checkout." + error)}
          action={error === "unconfirmed" && (
            <Button loading={checkingCart} onClick={() => void checkCart()}>{translate("checkout.checkCart")}</Button>
          )} />
      )}
      {guestCart.items.length > 0 && (
        <Alert type="info" showIcon message={translate("checkout.guestItems")}
          action={<Link href={cartPath}>{translate("cart.open")}</Link>} />
      )}
      {cart.isPending ? <Skeleton active /> : cart.isError ? (
        <Alert type="error" showIcon message={translate("cart.loadError")}
          action={<Button loading={checkingCart} onClick={() => void checkCart()}>{translate("storefront.retry")}</Button>} />
      ) : cart.items.length === 0 ? <EmptyCheckout /> : (
        <>
          {actions.error && <Alert type="error" showIcon message={translate(actions.error)} />}
          {lookupFailed && (
            <Alert type="warning" showIcon message={translate("cart.productLookupError")}
              action={<Button loading={details.isFetching} onClick={() => void details.refetch()}>{translate("storefront.retry")}</Button>} />
          )}
          <div className="storefront-cart">
            <CartItems pageParam="checkoutPage" items={cart.items} products={products} loading={details.isPending} drafts={drafts}
              actions={{ ...actions, busy: busy || checkingCart }} keepFailedDraft />
            <aside aria-labelledby="checkout-total">
              <Card>
                <h2 id="checkout-total">{translate("cart.estimate")}</h2>
                {details.isPending ? <Skeleton active paragraph={false} /> : (
                  <>
                    <ul className="storefront-cart__totals">
                      {Array.from(estimate.amounts, ([currency, amount]) => (
                        <li key={currency}>{formatCatalogAmount(locale, amount, currency)}</li>
                      ))}
                    </ul>
                    {estimate.incomplete && !lookupFailed && <p>{translate("checkout.unavailable")}</p>}
                  </>
                )}
                <p className="storefront-cart__note">{translate("cart.estimateNote")}</p>
                <Flex vertical gap="small" align="start">
                  {drafts.hasUnsaved && <Alert type="warning" showIcon message={translate("checkout.unsavedQuantities")} />}
                  <Button className="storefront-checkout__submit" type="primary" loading={mutation.isPending} disabled={!canSubmit || busy}
                    onClick={() => void submit()}>{translate("checkout.createOrder")}</Button>
                  <Link href={cartPath}>{translate("cart.open")}</Link>
                </Flex>
              </Card>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function CheckoutSuccess({ order, ownerId }: { order: CreatedOrder; ownerId: number }) {
  const translate = useTranslate();
  const locale = useLocale();
  const { query } = useOne<OrderDetail>({
    resource: orders.name,
    dataProviderName: orders.meta.dataProviderName,
    id: order.id,
    meta: { ownerId },
    queryOptions: { gcTime: 0, retry: false, refetchOnWindowFocus: false },
    errorNotification: false,
  });
  const detail = query.data?.data;
  const status = detail?.status ?? order.status;
  const priceFormat = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <div className="storefront-cart__section">
      <Result className="storefront-cart__state" status="success" title={translate("checkout.created", { id: order.id })}
        subTitle={translate("checkout.status." + status)}
        extra={<Button type="primary" href={getLocalizedPath(locale, "/catalog")}>{translate("storefront.toCatalog")}</Button>} />
      {query.isPending ? <Skeleton active /> : query.isError ? (
        <Alert type="warning" showIcon message={translate("checkout.detailsError")}
          action={<Button loading={query.isFetching} onClick={() => void query.refetch()}>{translate("storefront.retry")}</Button>} />
      ) : detail && (
        <Card>
          <h2>{translate("checkout.items")}</h2>
          <CartItems pageParam="orderItemsPage" editable={false} items={detail.items.map((item) => {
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
        </Card>
      )}
    </div>
  );
}
