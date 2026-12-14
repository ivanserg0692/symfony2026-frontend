import { Skeleton } from "antd";
import { Suspense, type PropsWithChildren } from "react";
import { StorefrontLayout } from "@/components/storefront/layout";

export default function OrdersLayout({ children }: PropsWithChildren) {
  return <Suspense fallback={<Skeleton active />}><StorefrontLayout>{children}</StorefrontLayout></Suspense>;
}
