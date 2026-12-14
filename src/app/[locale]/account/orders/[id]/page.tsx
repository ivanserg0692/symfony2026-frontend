import { notFound } from "next/navigation";
import { positiveId } from "@/components/storefront/catalog/query";
import { StorefrontOrder } from "@/components/storefront/orders/orders";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const id = positiveId((await params).id);
  if (id === null) notFound();
  return <StorefrontOrder id={id} />;
}
