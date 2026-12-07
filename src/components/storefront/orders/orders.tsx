"use client";

import { useGetIdentity, useList, useOne, useTranslate } from "@refinedev/core";
import { Alert, Button, Card, Collapse, Descriptions, Empty, Flex, Pagination, Result, Skeleton, Tag } from "antd";
import ruRU from "antd/locale/ru_RU";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "@/hooks/use-locale";
import { useUrlPage } from "@/hooks/use-url-page";
import type { ApiError } from "@/lib/api-client";
import { getLocalizedPath } from "@/lib/i18n";
import { loginWithReturn } from "@/lib/login-return";
import { orders } from "@/providers/storefront-resources";
import type { Order, OrderDetail } from "@/types/order";
import { OrderItems, useOrderPriceFormat } from "./order-items";

const ORDERS_PAGE_SIZE = 20;
const ORDERS_PATH = "/account/orders";

export function StorefrontOrders() {
  const translate = useTranslate();

  return (
    <div className="storefront-cart__section">
      <h1>{translate("orders.title")}</h1>
      <RequireOrderOwner path={ORDERS_PATH}>
        {(ownerId) => <OrdersList key={ownerId} ownerId={ownerId} />}
      </RequireOrderOwner>
    </div>
  );
}

export function StorefrontOrder({ id }: { id: number }) {
  const translate = useTranslate();
  const locale = useLocale();

  return (
    <div className="storefront-cart__section">
      <Link href={getLocalizedPath(locale, ORDERS_PATH)}>{translate("orders.backToList")}</Link>
      <h1>{translate("orders.number", { id })}</h1>
      <RequireOrderOwner path={ORDERS_PATH + "/" + id}>
        {(ownerId) => <OrderContent key={ownerId + ":" + id} id={id} ownerId={ownerId} />}
      </RequireOrderOwner>
    </div>
  );
}

function RequireOrderOwner({ path, children }: { path: string; children: (ownerId: number) => ReactNode }) {
  const identity = useGetIdentity<{ id?: number } | null>({ queryOptions: { refetchOnMount: "always" } });
  if (identity.isFetching) return <Skeleton active />;
  return identity.data?.id ? children(identity.data.id) : <OrdersSignIn path={path} />;
}

function OrdersSignIn({ path }: { path: string }) {
  const translate = useTranslate();
  const locale = useLocale();
  return <Result title={translate("orders.signInRequired")}
    extra={<Button type="primary" href={loginWithReturn(locale, getLocalizedPath(locale, path))}>
      {translate("auth.actions.login")}
    </Button>} />;
}

function OrdersList({ ownerId }: { ownerId: number }) {
  const translate = useTranslate();
  const locale = useLocale();
  const price = useOrderPriceFormat();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const { currentPage, changePage } = useUrlPage("ordersPage");
  const [opened, setOpened] = useState<{ page: number; key: string }>();
  const { result, query } = useList<Order, ApiError>({
    resource: orders.name,
    pagination: { currentPage, pageSize: ORDERS_PAGE_SIZE, mode: "server" },
    meta: { ownerId },
    queryOptions: { placeholderData: undefined, retry: false },
    errorNotification: false,
  });
  const total = result.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE));
  const pageOutOfRange = query.isSuccess && currentPage > lastPage;

  useEffect(() => {
    if (pageOutOfRange) changePage(lastPage, true);
  }, [pageOutOfRange, changePage, lastPage]);

  if (query.error?.statusCode === 401) return <OrdersSignIn path={ORDERS_PATH} />;
  if (query.isError) return <OrderLoadError message={translate("orders.loadError")} retry={query.refetch} busy={query.isFetching} />;
  if (query.isPending || pageOutOfRange) return <Skeleton active />;
  if (result.data.length === 0) return <Empty description={translate("orders.empty")} />;

  const activeKey = opened?.page === currentPage ? opened.key : undefined;

  return (
    <>
      <Collapse accordion destroyOnHidden activeKey={activeKey ?? []}
        onChange={([key]) => setOpened(key ? { page: currentPage, key } : undefined)}
        items={result.data.map((order) => {
          const key = String(order.id);
          return {
            key,
            label: (
              <Flex wrap align="center" gap="small">
                <strong>{translate("orders.number", { id: order.id })}</strong>
                <time dateTime={order.createdAt}>{date.format(new Date(order.createdAt))}</time>
                <OrderStatus status={order.status} />
                <span>{translate("orders.finalPrice")} {price.format(Number(order.finalPrice))}</span>
              </Flex>
            ),
            children: activeKey === key ? <OrderContent id={order.id} ownerId={ownerId} preview /> : null,
          };
        })} />
      {lastPage > 1 && (
        <nav aria-label={translate("orders.pagination")}>
          <Pagination current={currentPage} pageSize={ORDERS_PAGE_SIZE} total={total}
            showSizeChanger={false} showLessItems locale={locale === "ru" ? ruRU.Pagination : undefined}
            onChange={(page) => { setOpened(undefined); changePage(page); }} />
        </nav>
      )}
    </>
  );
}

function OrderStatus({ status }: { status: Order["status"] }) {
  const translate = useTranslate();
  return <Tag>{translate("checkout.status." + status)}</Tag>;
}

function OrderContent({ id, ownerId, preview = false }: { id: number; ownerId: number; preview?: boolean }) {
  const translate = useTranslate();
  const locale = useLocale();
  const price = useOrderPriceFormat();
  const path = ORDERS_PATH + "/" + id;
  const { query } = useOne<OrderDetail, ApiError>({
    resource: orders.name,
    id,
    meta: { ownerId },
    queryOptions: { placeholderData: undefined, retry: false },
    errorNotification: false,
  });
  if (query.error?.statusCode === 401) return <OrdersSignIn path={path} />;
  if (query.error?.statusCode === 404) return <Result status="404" title={translate("orders.notFound")} />;
  if (query.isError) return <OrderLoadError message={translate("checkout.detailsError")} retry={query.refetch} busy={query.isFetching} />;
  if (query.isPending) return <Skeleton active />;
  const detail = query.data?.data;
  if (!detail) return null;

  if (preview) return <OrderItems items={detail.items} previewHref={getLocalizedPath(locale, path)} />;

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <>
      <Card>
        <Descriptions column={{ xs: 1, sm: 2, md: 2, lg: 3, xl: 3, xxl: 3 }} items={[
          { key: "status", label: translate("orders.status"), children: <OrderStatus status={detail.status} /> },
          { key: "createdAt", label: translate("orders.date"), children: <time dateTime={detail.createdAt}>{date.format(new Date(detail.createdAt))}</time> },
          { key: "total", label: translate("orders.total"), children: price.format(Number(detail.totalPrice)) },
          { key: "discount", label: translate("orders.discount"), children: price.format(Number(detail.totalDiscount)) },
          { key: "final", label: translate("orders.finalPrice"), children: price.format(Number(detail.finalPrice)) },
        ]} />
      </Card>
      <Card>
        <h2>{translate("checkout.items")}</h2>
        <OrderItems items={detail.items} />
      </Card>
    </>
  );
}

function OrderLoadError({ message, retry, busy }: { message: string; retry: () => Promise<unknown>; busy: boolean }) {
  const translate = useTranslate();
  return <Alert type="error" showIcon message={message}
    action={<Button loading={busy} onClick={() => void retry()}>{translate("storefront.retry")}</Button>} />;
}
