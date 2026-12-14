import { Suspense } from "react";
import { Skeleton } from "antd";
import { StorefrontCheckout } from "@/components/storefront/checkout/checkout";
import { StorefrontLayout } from "@/components/storefront/layout";

export default function CheckoutPage() {
  return (
    <Suspense fallback={<Skeleton active />}>
      <StorefrontLayout>
        <StorefrontCheckout />
      </StorefrontLayout>
    </Suspense>
  );
}
