import type { CartItem } from "@/types/cart";
import type { CatalogElementDetail } from "@/types/catalog";
import { effectiveCatalogPrice } from "../catalog/price";

export function cartEstimate(items: CartItem[], products: Record<number, CatalogElementDetail>) {
  const amounts = new Map<string, number>();
  const overflow = new Set<string>();
  let incomplete = false;

  for (const item of items) {
    const product = products[item.catalogElementId];
    const price = product?.active && product.totalStock >= item.quantity
      ? effectiveCatalogPrice(product.productPrices)
      : null;
    if (!price) {
      incomplete = true;
      continue;
    }
    const total = (amounts.get(price.currency) ?? 0) + price.amount * item.quantity;
    if (!Number.isSafeInteger(total)) {
      incomplete = true;
      overflow.add(price.currency);
    }
    amounts.set(price.currency, total);
  }
  overflow.forEach((currency) => amounts.delete(currency));
  return { amounts, incomplete };
}
