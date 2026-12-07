import { act, useSyncExternalStore, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Refine, useInvalidateAuthStore } from "@refinedev/core";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddToCart } from "@/components/storefront/cart/components/add-to-cart";
import { StorefrontCart } from "@/components/storefront/cart/components/cart";
import { CartMenu } from "@/components/storefront/cart/components/cart-menu";
import { CartProvider } from "@/components/storefront/cart/cart-provider";
import { guestCartKey, readGuestCart } from "@/components/storefront/cart/guest-cart-storage";
import { StorefrontCheckout } from "@/components/storefront/checkout/checkout";
import { StorefrontOrder, StorefrontOrders } from "@/components/storefront/orders/orders";
import { ProductCard } from "@/components/storefront/catalog/product-card";
import { API_URL } from "@/lib/api-client";
import { safeLoginReturn } from "@/lib/login-return";
import { authProviderClient } from "@/providers/auth-provider/auth-provider.client";
import { dataProviders } from "@/providers/data-provider";
import { storefrontResources } from "@/providers/storefront-resources";
import { createI18nProvider } from "@/providers/i18n-provider";
import { AppThemeProvider } from "@/providers/theme-provider";
import type { CartItem, CartTransferResult } from "@/types/cart";
import type { CatalogElement } from "@/types/catalog";
import { json } from "./api-mock";

vi.mock("next/navigation", () => ({
  useParams: () => ({ locale: "ru" }),
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribeToUrl, () => window.location.search)),
}));

function subscribeToUrl(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

const position = (id: number, catalogElementId: number, quantity: number): CartItem =>
  ({ id, catalogElementId, quantity, sort: id, createdAt: "", updatedAt: "" });

const catalogProduct: CatalogElement = {
  id: 7,
  name: "Клавиатура",
  active: true,
  totalStock: 5,
  picture: null,
  description: null,
  slug: null,
  sort: null,
  productPrices: [],
};

function TestApp({ children }: PropsWithChildren) {
  return (
    <AppThemeProvider>
      <Refine authProvider={authProviderClient} dataProvider={dataProviders} resources={storefrontResources} i18nProvider={createI18nProvider("ru")}
        options={{ disableTelemetry: true }}>
        <CartProvider>{children}</CartProvider>
        <RefreshIdentity />
      </Refine>
    </AppThemeProvider>
  );
}

function RefreshIdentity() {
  const invalidate = useInvalidateAuthStore();
  return <button type="button" onClick={() => void invalidate()}>Refresh identity</button>;
}

describe("storefront cart", () => {
  let container: HTMLDivElement;
  let root: Root;
  let ownerId: number | null;
  let items: CartItem[];
  let itemUpdateStatus: number;
  let addStatus: number;
  let cartStatus: number;
  let catalogStock: number;
  let loseTransferResponse: boolean;
  let completedTransfers: Map<string, CartTransferResult>;
  let sendOrder: () => Response;
  let waitForCartResponse: Promise<void> | undefined;
  let requests: { path: string; method: string; body: unknown }[];

  beforeEach(() => {
    window.history.replaceState({}, "", "/ru/cart");
    // Next.js notifies useSearchParams when either history method is called.
    for (const method of ["pushState", "replaceState"] as const) {
      const update = window.history[method].bind(window.history);
      vi.spyOn(window.history, method).mockImplementation((...args: Parameters<History["pushState"]>) => {
        update(...args);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
    }
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    window.localStorage.removeItem(guestCartKey);
    ownerId = 4;
    catalogStock = 5;
    loseTransferResponse = false;
    completedTransfers = new Map();
    items = [position(21, 7, 2), position(22, 404, 1)];
    itemUpdateStatus = addStatus = cartStatus = 200;
    requests = [];
    waitForCartResponse = undefined;
    sendOrder = () => {
      items = [];
      return json({ id: 81, status: "pending", items: [] }, 201);
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const requestUrl = new URL(url);
      const path = requestUrl.pathname.replace("/api/v1", "");
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
      requests.push({ path, method, body });

      if (path === "/auth/me") return ownerId ? json({ id: ownerId }) : json({}, 401);
      if (path === "/auth/csrf") return json({ token: "csrf", token_id: "api_mutation", header_name: "X-CSRF-TOKEN" });
      if (path === "/auth/refresh") return json({}, 401);
      if (path === "/auth/logout") return new Response(null, { status: 204 });
      const productId = Number(path.match(/^\/catalog\/elements\/(\d+)$/)?.[1]);
      if (productId >= 7 && productId <= 17) return json({
        id: productId, name: productId === 7 ? "Клавиатура" : "Товар " + productId, active: true, totalStock: catalogStock, picture: null,
        productPrices: [{ price: 12345, currency: "RUB", active: true, validFrom: null,
          validTo: null, priceType: { active: true, code: "BASE" } }],
      });
      if (path === "/catalog/elements/404") return json({}, 404);
      if (path === "/cart" && method === "GET") {
        if (waitForCartResponse) await waitForCartResponse;
        return cartStatus === 200 ? json({ id: ownerId, items }) : json({}, cartStatus);
      }
      if (path === "/orders" && method === "POST") return sendOrder();
      const orderSummary = {
        status: "pending", createdAt: "2026-12-01T10:00:00Z",
        totalPrice: "124.90", totalDiscount: "25.00", finalPrice: "99.90",
      };
      if (path === "/orders" && method === "GET") {
        const page = Number(requestUrl.searchParams.get("page"));
        return json({
          items: [{ ...orderSummary, id: page === 2 ? 81 : 82 }],
          pagination: { page, limit: 20, total: 21, pages: 2 },
        });
      }
      if (path === "/orders/81" && method === "GET") return json({
        ...orderSummary, id: 81, items: Array.from({ length: 11 }, (_, index) => ({
          id: index + 1,
          quantity: index === 0 ? 2 : 1,
          finalUnitPrice: index === 0 ? "99.90" : "10.00",
          productSnapshot: { product: {
            name: index === 0 ? "Клавиатура из снимка" : "Позиция заказа " + (index + 1),
            pictureKey: index === 0 ? "products/keyboard/main.webp" : null,
          } },
        })),
      });
      if (path === "/orders/999" && method === "GET") return json({}, 404);
      if (path === "/cart/transfer" && method === "POST") {
        const previous = completedTransfers.get(body.operationId);
        if (previous) return json(previous);

        const result: CartTransferResult = { transferred: [], unavailable: [] };
        const replace = body.mode === "replace";
        for (const line of body.items) {
          const existing = items.find(({ catalogElementId }) => catalogElementId === line.productId);
          const quantity = line.quantity + (replace ? 0 : (existing?.quantity ?? 0));
          if (line.productId !== 7 || quantity > catalogStock) {
            result.unavailable.push(line.productId);
            continue;
          }
          result.transferred.push(line.productId);
        }
        if (replace && result.unavailable.length) result.transferred = [];
        if (replace && result.transferred.length) items = [];
        for (const line of body.items) {
          if (!result.transferred.includes(line.productId)) continue;
          const existing = items.find(({ catalogElementId }) => catalogElementId === line.productId);
          items = [position(existing?.id ?? 21, line.productId, line.quantity + (existing?.quantity ?? 0)),
            ...items.filter(({ catalogElementId }) => catalogElementId !== line.productId)];
        }
        completedTransfers.set(body.operationId, result);

        if (loseTransferResponse) throw new TypeError("Connection closed");
        return json(result);
      }
      if (path === "/cart/items" && method === "POST") {
        if (addStatus !== 200) return json({}, addStatus);
        const existing = items.find(({ catalogElementId }) => catalogElementId === body.productId);
        const item = existing
          ? { ...existing, quantity: existing.quantity + body.quantity }
          : position(21, body.productId, body.quantity);
        items = [item, ...items.filter(({ id }) => id !== item.id)];
        return json(item, 201);
      }
      if (path === "/cart/items/21" && method === "PATCH") {
        if (itemUpdateStatus !== 200) return json({}, itemUpdateStatus);
        items = [{ ...items[0], quantity: body.quantity }, ...items.slice(1)];
        return json(items[0]);
      }
      if (path === "/cart" && method === "DELETE") {
        items = [];
        return new Response(null, { status: 204 });
      }
      if (/^\/cart\/items\/\d+$/.test(path) && method === "DELETE") {
        items = items.filter((item) => !path.endsWith(`/${item.id}`));
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected ${method} ${path}`);
    }));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const mount = async (children: ReactNode) => {
    await act(async () => root.render(<TestApp>{children}</TestApp>));
  };
  const buttons = (label: string) => Array.from(document.querySelectorAll("button"))
    .filter((button) => button.textContent?.trim() === label);
  const cartTrigger = () => container.querySelector<HTMLButtonElement>(".storefront-cart-menu button")!;
  const stepper = (within: ParentNode, name = "Клавиатура") =>
    within.querySelector<HTMLElement>(`[aria-label="Количество: ${name}"]`)!;
  const quantityInput = (within: ParentNode) => stepper(within).querySelector<HTMLInputElement>("input")!;
  const increase = (within: ParentNode) => within.querySelector<HTMLButtonElement>('[aria-label="Увеличить количество: Клавиатура"]')!;
  const decrease = (within: ParentNode) => within.querySelector<HTMLButtonElement>('[aria-label="Уменьшить количество: Клавиатура"]')!;
  const links = () => Array.from(container.querySelectorAll("a"), (anchor) => anchor.getAttribute("href"));
  const text = () => container.textContent ?? "";
  const cartReads = () => requests.filter(({ path, method }) => path === "/cart" && method === "GET");
  const productReads = () => requests.filter(({ path }) => path.startsWith("/catalog/elements/"));
  const waitFor = async (assertion: () => void) => {
    const deadline = Date.now() + 3000;
    while (true) {
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      try {
        assertion();
        return;
      } catch (error) {
        if (Date.now() >= deadline) throw error;
      }
    }
  };
  const click = (element: HTMLElement) => act(async () => element.click());
  const section = (label: string) => Array.from(container.querySelectorAll<HTMLElement>("[aria-expanded]"))
    .find((element) => element.textContent?.trim() === label);
  const openGuest = async (count: number) => {
    const label = "Гостевая корзина (" + count + ")";
    await waitFor(() => expect(section(label)).toHaveAttribute("aria-expanded", "false"));
    await click(section(label)!);
  };
  const change = (input: HTMLInputElement, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  it("links a guest cart to checkout and returns the guest to the cart after sign-in", async () => {
    ownerId = null;
    window.localStorage.setItem(guestCartKey, JSON.stringify({
      items: [{ productId: 7, quantity: 1, lineId: "guest-7" }],
    }));
    await mount(<StorefrontCart />);
    await waitFor(() => expect(links()).toContain("/ru/checkout"));

    await mount(<StorefrontCheckout />);
    await waitFor(() => expect(text()).toContain("Войдите, чтобы оформить заказ"));
    expect(links()).toContain("/ru/login?to=%2Fru%2Fcart");
    expect(buttons("Создать заказ")).toHaveLength(0);
    expect(cartReads()).toHaveLength(0);
  });

  it("shows an empty account cart on direct checkout", async () => {
    items = [];
    await mount(<StorefrontCheckout />);
    await waitFor(() => expect(text()).toContain("Корзина пуста"));
    expect(links()).toContain("/ru/catalog");
    expect(buttons("Создать заказ")).toHaveLength(0);
  });

  it.each([
    { Page: StorefrontCart, path: "/ru/cart", pageParam: "cartPage" },
    { Page: StorefrontCheckout, path: "/ru/checkout", pageParam: "checkoutPage" },
  ])("paginates $path and keeps the full estimate", async ({ Page, path, pageParam }) => {
    items = Array.from({ length: 11 }, (_, index) => position(21 + index, 7 + index, 1));
    window.history.replaceState(null, "", `${path}?${pageParam}=invalid&view=summary#total`);
    await mount(<Page />);
    const rows = () => container.querySelectorAll(".storefront-cart__item");
    const estimate = () => container.querySelector(".storefront-cart__totals");
    const pagination = () => container.querySelector<HTMLElement>('nav[aria-label="Страницы списка товаров"]');

    await waitFor(() => expect(estimate()).toHaveTextContent(/1\s?357,95/));
    expect(rows()).toHaveLength(10);
    expect(window.location.search).toBe("?view=summary");
    await click(pagination()!.querySelector<HTMLElement>('[title="2"]')!);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Товар 17");
    expect(estimate()).toHaveTextContent(/1\s?357,95/);
    expect(window.location.search).toBe(`?view=summary&${pageParam}=2`);

    await click(buttons("Удалить")[0]);
    await waitFor(() => expect(estimate()).toHaveTextContent(/1\s?234,50/));
    expect(rows()).toHaveLength(10);
    expect(pagination()).toBeNull();
    expect(window.location.search).toBe("?view=summary");
    expect(window.location.hash).toBe("#total");
  });

  it("restores independent account and guest pages from the URL and browser history", async () => {
    items = Array.from({ length: 11 }, (_, index) => position(21 + index, 7 + index, 1));
    window.localStorage.setItem(guestCartKey, JSON.stringify({
      items: items.map(({ catalogElementId }) => ({ productId: catalogElementId, quantity: 1, lineId: `guest-${catalogElementId}` })),
    }));
    window.history.replaceState(null, "", "/ru/cart?cartPage=2&view=summary#total");
    await mount(<StorefrontCart />);
    await openGuest(11);
    const lists = () => Array.from(container.querySelectorAll(".storefront-cart__items"));
    const pagination = () => Array.from(container.querySelectorAll('nav[aria-label="Страницы списка товаров"]'));
    const pages = () => lists().map((list) => list.children.length);

    expect(pages()).toEqual([10, 1]);
    await click(pagination()[0].querySelector<HTMLElement>('[title="2"]')!);
    expect(pages()).toEqual([1, 1]);
    expect(window.location.search).toBe("?cartPage=2&view=summary&guestCartPage=2");
    await click(pagination()[1].querySelector<HTMLElement>('[title="1"]')!);
    expect(pages()).toEqual([1, 10]);
    expect(window.location.search).toBe("?view=summary&guestCartPage=2");
    expect(window.location.hash).toBe("#total");

    await act(async () => window.history.back());
    await waitFor(() => expect(pages()).toEqual([1, 1]));
    await act(async () => window.history.back());
    await waitFor(() => expect(pages()).toEqual([10, 1]));
    await act(async () => window.history.forward());
    await waitFor(() => expect(pages()).toEqual([1, 1]));
  });

  it("blocks order creation for unsaved quantities on other pages and recalculates after saving", async () => {
    items = Array.from({ length: 11 }, (_, index) => position(21 + index, 7 + index, 1));
    await mount(<StorefrontCheckout />);
    const submit = () => buttons("Создать заказ")[0];
    const input = () => container.querySelector<HTMLInputElement>("#cart-quantity-21")!;
    const goToPage = (page: number) => click(container.querySelector<HTMLElement>(
      `.ant-pagination-item[title="${page}"]`,
    )!);
    const estimate = () => container.querySelector(".storefront-cart__totals");

    await waitFor(() => expect(submit()).toBeEnabled());
    await change(input(), "3");
    await goToPage(2);
    expect(input()).toBeNull();
    expect(submit()).toBeDisabled();
    expect(text()).toContain("Сохраните изменения количества");
    expect(estimate()).toHaveTextContent(/1\s?357,95/);
    await click(submit());
    expect(requests.some(({ path, method }) => path === "/orders" && method === "POST")).toBe(false);

    await goToPage(1);
    expect(input()).toHaveValue("3");
    itemUpdateStatus = 409;
    await click(buttons("Сохранить")[0]);
    await waitFor(() => expect(text()).toContain("Недостаточно товара в наличии."));
    expect(input()).toHaveValue("3");
    expect(submit()).toBeDisabled();
    expect(estimate()).toHaveTextContent(/1\s?357,95/);

    itemUpdateStatus = 200;
    let resolveRefresh!: () => void;
    waitForCartResponse = new Promise((resolve) => { resolveRefresh = resolve; });
    await click(buttons("Сохранить")[0]);
    await waitFor(() => expect(cartReads()).toHaveLength(2));
    expect(submit()).toBeDisabled();
    resolveRefresh();
    await waitFor(() => expect(submit()).toBeEnabled());
    expect(estimate()).toHaveTextContent(/1\s?604,85/);
    expect(input()).toHaveValue("3");
  });

  it("shows the empty Checkout state after removing its last item", async () => {
    items = [position(21, 7, 2)];
    await mount(<StorefrontCheckout />);
    await waitFor(() => expect(buttons("Создать заказ")[0]).toBeEnabled());
    await click(buttons("Удалить")[0]);
    await waitFor(() => expect(text()).toContain("Корзина пуста"));
    expect(buttons("Создать заказ")).toHaveLength(0);
  });

  it("creates one order without a payload and refreshes the account cart", async () => {
    items = [position(21, 7, 2)];
    await mount(<><CartMenu /><StorefrontCheckout /></>);
    await waitFor(() => expect(buttons("Создать заказ")[0]).toBeEnabled());
    expect(container.querySelector("#cart-quantity-21")).toHaveValue("2");

    await act(async () => {
      const submit = buttons("Создать заказ")[0];
      submit.click();
      submit.click();
    });

    await waitFor(() => {
      expect(text()).toContain("Заказ №81 создан");
      expect(text()).toContain("Клавиатура из снимка");
      expect(cartTrigger()).toHaveAttribute("aria-label", "Корзина");
    });
    const list = container.querySelector(".storefront-cart__items")!;
    expect(list.children).toHaveLength(10);
    expect(list.firstElementChild).toHaveTextContent("99,90");
    expect(list.firstElementChild).toHaveTextContent("Кол-во: 2");
    const picture = list.firstElementChild!.querySelector("img")!;
    expect(picture).toHaveAttribute("src", API_URL.replace(/\/+$/, "") + "/catalog/media/products/keyboard/main.webp");
    expect(picture).toHaveAttribute("alt", "Клавиатура из снимка");
    expect(list.children[1].querySelector(".storefront-picture__image > [role='img']")).toBeInTheDocument();

    await act(async () => { picture.dispatchEvent(new Event("error")); });
    expect(list.firstElementChild!.querySelector("img")).toBeNull();
    expect(list.firstElementChild!.querySelector(".storefront-picture__image > [role='img']")).toBeInTheDocument();
    expect(list.querySelector("input, button")).toBeNull();

    await click(container.querySelector<HTMLElement>('.ant-pagination-item[title="2"]')!);
    expect(list.children).toHaveLength(1);
    expect(list.firstElementChild).toHaveTextContent("Позиция заказа 11");
    expect(list.querySelector("input, button")).toBeNull();
    expect(window.location.search).toBe("?orderItemsPage=2");

    expect(requests.filter(({ path, method }) => path === "/orders" && method === "POST"))
      .toEqual([{ path: "/orders", method: "POST", body: null }]);
    const orderRequest = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith("/orders"));
    expect(orderRequest?.[1]?.body).toBeUndefined();
    expect(requests.some(({ method }) => method === "DELETE")).toBe(false);
  });

  it("keeps an unconfirmed checkout from posting again after checking the cart", async () => {
    items = [position(21, 7, 2)];
    sendOrder = () => { throw new TypeError("Connection closed"); };
    await mount(<StorefrontCheckout />);
    await waitFor(() => expect(buttons("Создать заказ")[0]).toBeEnabled());

    await click(buttons("Создать заказ")[0]);
    await waitFor(() => expect(text()).toContain("Не удалось подтвердить создание заказа"));
    const readsBeforeCheck = cartReads().length;
    await click(buttons("Проверить корзину")[0]);
    await waitFor(() => expect(cartReads()).toHaveLength(readsBeforeCheck + 1));

    expect(text()).not.toContain("Заказ №81 создан");
    expect(buttons("Создать заказ")[0]).toBeDisabled();
    expect(requests.filter(({ path, method }) => path === "/orders" && method === "POST")).toHaveLength(1);
  });

  it("refreshes the cart and availability after checkout is rejected for a conflict", async () => {
    items = [position(21, 7, 2)];
    sendOrder = () => {
      catalogStock = 1;
      return json({}, 409);
    };
    await mount(<StorefrontCheckout />);
    await waitFor(() => expect(buttons("Создать заказ")[0]).toBeEnabled());

    await click(buttons("Создать заказ")[0]);
    await waitFor(() => {
      expect(text()).toContain("проверьте обновлённый состав");
      expect(text()).toContain("не хватает остатка");
      expect(buttons("Создать заказ")[0]).toBeDisabled();
    });
    expect(cartReads()).toHaveLength(2);
  });

  it("checks guest stock, persists the cart across remounts and removes guest items locally", async () => {
    ownerId = null;
    const view = <><CartMenu /><StorefrontCart /><ProductCard product={catalogProduct} /></>;
    const product = () => container.querySelector<HTMLElement>(".storefront-add")!;
    await mount(view);
    await waitFor(() => expect(buttons("В корзину")[0]).toBeEnabled());

    catalogStock = 0;
    await click(buttons("В корзину")[0]);
    await waitFor(() => expect(text()).toContain("Недостаточно товара в наличии."));
    expect(readGuestCart().items).toEqual([]);

    catalogStock = 5;
    await click(buttons("В корзину")[0]);
    await waitFor(() => expect(quantityInput(product())).toHaveValue("1"));
    const original = readGuestCart().items[0];
    expect(original).toMatchObject({ id: expect.any(Number), sort: 0, productId: 7 });
    expect(Date.parse(original.createdAt)).toBeGreaterThan(0);
    expect(original.updatedAt).toBe(original.createdAt);

    await click(increase(product()));
    await waitFor(() => expect(quantityInput(product())).toHaveValue("2"));
    expect(readGuestCart().items).toEqual([expect.objectContaining({
      id: original.id, productId: 7, quantity: 2, sort: original.sort, createdAt: original.createdAt,
    })]);
    expect(Date.parse(readGuestCart().items[0].updatedAt)).toBeGreaterThanOrEqual(Date.parse(original.updatedAt));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 2");

    await act(async () => root.unmount());
    root = createRoot(container);
    await mount(view);
    await waitFor(() => expect(quantityInput(product())).toHaveValue("2"));
    await click(buttons("Удалить")[0]);
    await waitFor(() => expect(text()).toContain("Корзина пуста"));
    expect(window.localStorage.getItem(guestCartKey)).toBeNull();
    expect(requests.filter(({ path }) => path.startsWith("/cart"))).toEqual([]);
  });

  it("refreshes the guest cart when another tab writes or clears storage", async () => {
    ownerId = null;
    await mount(<><CartMenu /><StorefrontCart /></>);
    await waitFor(() => expect(text()).toContain("Корзина пуста"));

    await act(async () => {
      const newValue = JSON.stringify({ items: [{ productId: 7, quantity: 2, lineId: "guest-7" }] });
      window.localStorage.setItem(guestCartKey, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: guestCartKey, newValue, storageArea: window.localStorage }));
    });
    await waitFor(() => expect(text()).toContain("Клавиатура"));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 2");

    await act(async () => {
      window.localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { storageArea: window.localStorage }));
    });
    await waitFor(() => expect(text()).toContain("Корзина пуста"));
  });

  it("retries a guest read failure and migrates missing position fields without changing saved metadata", async () => {
    ownerId = null;
    const saved = {
      id: 1, productId: 404, quantity: 1, lineId: "guest-404", sort: 1,
      createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z",
    };
    window.localStorage.setItem(guestCartKey, JSON.stringify({
      items: [{ productId: 7, quantity: 1, lineId: "guest-7" }, saved],
    }));
    const originalGetItem = Storage.prototype.getItem;
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
      if (key === guestCartKey) throw new Error("Storage unavailable");
      return originalGetItem.call(this, key);
    });
    try {
      await mount(<StorefrontCart />);
      await waitFor(() => expect(text()).toContain("Не удалось загрузить корзину."));
    } finally {
      read.mockRestore();
    }

    await click(buttons("Повторить")[0]);
    await waitFor(() => expect(text()).toContain("Клавиатура"));
    expect(text()).not.toContain("Не удалось загрузить корзину.");
    const migrated = JSON.parse(window.localStorage.getItem(guestCartKey)!);
    expect(migrated.items).toEqual([
      expect.objectContaining({ id: 2, productId: 7, sort: 0, lineId: "guest-7" }),
      saved,
    ]);
  });

  it("confirms before clearing only the guest cart", async () => {
    window.localStorage.setItem(guestCartKey, JSON.stringify({ items: [{ productId: 7, quantity: 1, lineId: "guest-7" }] }));
    await mount(<StorefrontCart />);
    await openGuest(1);
    const current = section("Текущая корзина (2)")!;
    const guest = section("Гостевая корзина (1)")!;
    expect(current).toHaveAttribute("aria-expanded", "true");
    expect(guest).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => {
      const input = container.querySelector("#guest-cart-quantity-" + readGuestCart().items[0].id);
      expect(input?.closest(".storefront-cart__item")).toHaveTextContent("Клавиатура");
      expect(input).toHaveValue("1");
      expect(input).toBeEnabled();
    });
    await click(current);
    expect(current).toHaveAttribute("aria-expanded", "false");
    expect(guest).toHaveAttribute("aria-expanded", "true");

    await click(guest);
    expect(guest).toHaveAttribute("aria-expanded", "false");
    await click(guest);
    expect(guest).toHaveAttribute("aria-expanded", "true");

    const clearButtons = () => buttons("Очистить гостевую корзину");
    await click(clearButtons()[0]);
    await waitFor(() => expect(document.body.textContent).toContain("Удалить все товары из гостевой корзины?"));
    expect(readGuestCart().items).toHaveLength(1);
    await click(buttons("Отмена")[0]);
    expect(readGuestCart().items).toHaveLength(1);

    await click(clearButtons()[0]);
    await waitFor(() => expect(clearButtons()[1]).toBeEnabled());
    await click(clearButtons()[1]);
    await waitFor(() => expect(section("Гостевая корзина (1)")).toBeUndefined());
    expect(window.localStorage.getItem(guestCartKey)).toBeNull();
    expect(container.querySelector("#cart-quantity-21")).toHaveValue("2");
    expect(requests.filter(({ path, method }) => path.startsWith("/cart") && method !== "GET")).toEqual([]);
  });

  it("edits and removes guest items without mutating the signed-in cart", async () => {
    window.localStorage.setItem(guestCartKey, JSON.stringify({ items: [{ productId: 7, quantity: 1, lineId: "guest-7" }] }));
    await mount(<StorefrontCart />);
    await openGuest(1);

    const migrated = JSON.parse(window.localStorage.getItem(guestCartKey)!).items[0];
    expect(migrated).toMatchObject({ id: expect.any(Number), productId: 7, sort: 0, lineId: "guest-7" });
    expect(migrated.id).not.toBe(migrated.productId);
    expect(Date.parse(migrated.createdAt)).toBeGreaterThan(0);
    expect(migrated.updatedAt).toBe(migrated.createdAt);
    const input = container.querySelector<HTMLInputElement>("#guest-cart-quantity-" + migrated.id)!;
    const row = input.closest("li")!;
    const rowButton = (label: string) => buttons(label).find((button) => row.contains(button))!;
    await waitFor(() => expect(input).toBeEnabled());
    await change(input, "6");
    await click(rowButton("Сохранить"));
    await waitFor(() => {
      expect(row.closest(".storefront-cart__section")).toHaveTextContent("Недостаточно товара в наличии.");
      expect(input).toHaveValue("1");
    });
    expect(readGuestCart().items[0].quantity).toBe(1);

    await change(input, "3");
    await click(rowButton("Сохранить"));
    await waitFor(() => expect(readGuestCart().items[0].quantity).toBe(3));
    expect(input).toHaveValue("3");
    expect(container.querySelector("#cart-quantity-21")).toHaveValue("2");

    await click(rowButton("Удалить"));
    await waitFor(() => expect(section("Гостевая корзина (1)")).toBeUndefined());
    expect(row.isConnected).toBe(false);
    expect(readGuestCart().items).toEqual([]);
    expect(requests.filter(({ path, method }) => path.startsWith("/cart") && method !== "GET")).toEqual([]);
  });

  it("replays an unacknowledged merge after reload and keeps only unavailable guest lines", async () => {
    window.localStorage.setItem(guestCartKey, JSON.stringify({ items: [
      { productId: 7, quantity: 1, lineId: "guest-7" },
      { productId: 404, quantity: 1, lineId: "guest-404" },
    ] }));
    loseTransferResponse = true;
    await mount(<StorefrontCart />);
    await openGuest(2);
    await waitFor(() => expect(buttons("Объединить корзины")[0]).toBeEnabled());
    await click(buttons("Объединить корзины")[0]);
    await waitFor(() => expect(text()).toContain("Не удалось подтвердить перенос."));
    expect(readGuestCart().items).toHaveLength(2);
    expect(items.find(({ catalogElementId }) => catalogElementId === 7)?.quantity).toBe(3);

    loseTransferResponse = false;
    await act(async () => root.unmount());
    const pending = readGuestCart();
    const legacyItems = pending.items.map(({ productId, quantity, lineId }) => ({ productId, quantity, lineId }));
    window.localStorage.setItem(guestCartKey, JSON.stringify({ items: legacyItems, transfer: pending.transfer }));
    root = createRoot(container);
    await mount(<StorefrontCart />);
    await openGuest(2);
    await waitFor(() => expect(buttons("Повторить перенос")[0]).toBeEnabled());
    expect(buttons("Очистить гостевую корзину")[0]).toBeDisabled();
    await click(buttons("Повторить перенос")[0]);
    await waitFor(() => expect(text()).toContain("Часть товаров перенесена."));
    const calls = requests.filter(({ path }) => path === "/cart/transfer");
    expect(calls).toHaveLength(2);
    expect(calls[0].body).not.toHaveProperty("ownerId");
    expect(calls[1].body).toEqual(calls[0].body);
    expect(items.find(({ catalogElementId }) => catalogElementId === 7)?.quantity).toBe(3);
    expect(readGuestCart()).toEqual({ items: [expect.objectContaining({
      productId: 404, quantity: 1, lineId: "guest-404", sort: 1,
    })] });

    await click(buttons("Объединить корзины")[0]);
    await waitFor(() => expect(text()).toContain("Товары остались в гостевой корзине."));
    expect(requests.filter(({ path }) => path === "/cart/transfer")[2].body)
      .toMatchObject({ items: [{ productId: 404, quantity: 1 }] });
  });

  it("requires confirmation to replace the account cart and clears guest items after success", async () => {
    // Ant Design measures scrollbar pseudo-element styles, which jsdom does not implement.
    const getComputedStyle = window.getComputedStyle.bind(window);
    vi.stubGlobal("getComputedStyle", (element: Element) => getComputedStyle(element));
    window.localStorage.setItem(guestCartKey, JSON.stringify({ items: [{ productId: 7, quantity: 1, lineId: "guest-7" }] }));
    await mount(<StorefrontCart />);
    await openGuest(1);
    const replace = () => buttons("Заменить текущую корзину").find((button) => container.contains(button))!;
    const dialog = () => document.querySelector('[role="dialog"]');
    const dialogButton = (label: string) => buttons(label).find((button) => dialog()?.contains(button))!;
    const transferRequests = () => requests.filter(({ path }) => path === "/cart/transfer");
    await waitFor(() => expect(replace()).toBeEnabled());

    await click(replace());
    await waitFor(() => {
      expect(dialog()).toHaveAccessibleName("Вы уверены, что хотите заменить текущую корзину?");
      expect(dialog()).toHaveTextContent("Текущая корзина будет полностью очищена и заменена товарами из гостевой корзины.");
    });
    expect(transferRequests()).toEqual([]);
    await click(dialogButton("Отмена"));
    await waitFor(() => expect(dialog()).toBeNull());
    expect(transferRequests()).toEqual([]);

    await click(replace());
    await waitFor(() => expect(dialogButton("Заменить текущую корзину")).toBeEnabled());
    await click(dialogButton("Заменить текущую корзину"));

    await waitFor(() => expect(text()).toContain("Товары перенесены в корзину аккаунта."));
    expect(section("Гостевая корзина (1)")).toBeUndefined();
    expect(section("Текущая корзина (1)")).toBeUndefined();
    expect(transferRequests()).toEqual([expect.objectContaining({ body: expect.objectContaining({ mode: "replace" }) })]);
    expect(items).toEqual([expect.objectContaining({ catalogElementId: 7, quantity: 1 })]);
    expect(window.localStorage.getItem(guestCartKey)).toBeNull();
  });

  it("shows the saved quantity and synchronizes edits from the product, panel and full cart", async () => {
    await mount(<><CartMenu /><StorefrontCart /><AddToCart id={7} name="Клавиатура" stock={5} /></>);
    const product = () => container.querySelector<HTMLElement>(".storefront-add")!;
    await waitFor(() => expect(quantityInput(product())).toHaveValue("2"));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 3");
    expect(buttons("В корзину")).toHaveLength(0);

    await act(async () => cartTrigger().dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    await waitFor(() => expect(cartTrigger()).toHaveAttribute("aria-expanded", "true"));
    const panel = container.querySelector<HTMLElement>(".storefront-cart-menu__panel")!;
    await waitFor(() => expect(quantityInput(panel)).toHaveValue("2"));
    expect(panel.querySelector('a[href="/ru/cart"]')).toHaveTextContent("Перейти в корзину");
    expect(panel).toHaveTextContent("Товар №404");
    expect(cartReads()).toHaveLength(1);
    expect(productReads()).toHaveLength(2);

    await click(increase(product()));
    await waitFor(() => expect(quantityInput(panel)).toHaveValue("3"));
    expect(text()).toContain("370,35");
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 4");
    expect(cartReads()).toHaveLength(2);
    expect(productReads()).toHaveLength(2);

    itemUpdateStatus = 400;
    await click(decrease(panel));
    await waitFor(() => expect(panel).toHaveTextContent("Не удалось сохранить количество"));
    expect(quantityInput(product())).toHaveValue("3");
    expect(quantityInput(panel)).toHaveValue("3");
    expect(cartReads()).toHaveLength(2);

    itemUpdateStatus = 200;
    await click(decrease(panel));
    await waitFor(() => expect(quantityInput(product())).toHaveValue("2"));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 3");

    const input = container.querySelector<HTMLInputElement>("#cart-quantity-21")!;
    await change(input, "4");
    await click(buttons("Сохранить")[0]);
    await waitFor(() => expect(quantityInput(panel)).toHaveValue("4"));
    expect(quantityInput(product())).toHaveValue("4");
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 5");

    await click(panel.querySelector<HTMLButtonElement>('button[aria-label="Удалить: Клавиатура"]')!);
    await waitFor(() => expect(buttons("В корзину")[0]).toBeEnabled());
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 1");
    expect(cartReads()).toHaveLength(5);

    await act(async () => panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(cartTrigger()).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(cartTrigger());
  });

  it("saves a manually entered quantity once and restores the saved value after invalid input or failure", async () => {
    await mount(<CartMenu />);
    await click(cartTrigger());
    const panel = container.querySelector<HTMLElement>(".storefront-cart-menu__panel")!;
    await waitFor(() => expect(quantityInput(panel)).toBeEnabled());
    const input = quantityInput(panel);
    const updates = () => requests.filter(({ method }) => method === "PATCH");

    await act(async () => input.focus());
    await change(input, "5");
    await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await waitFor(() => expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 6"));
    expect(updates()).toEqual([{ path: "/cart/items/21", method: "PATCH", body: { quantity: 5 } }]);
    expect(input).toHaveValue("5");

    for (const invalid of ["", "0", "6", "2.5"]) {
      await act(async () => input.focus());
      await change(input, invalid);
      await act(async () => input.blur());
      expect(input).toHaveValue("5");
    }
    expect(updates()).toHaveLength(1);

    itemUpdateStatus = 409;
    await act(async () => input.focus());
    await change(input, "3");
    await act(async () => input.blur());
    await waitFor(() => expect(panel).toHaveTextContent("Недостаточно товара"));
    expect(updates()).toHaveLength(2);
    expect(input).toHaveValue("5");

    itemUpdateStatus = 200;
    await act(async () => input.focus());
    await change(input, "4");
    await act(async () => input.blur());
    await waitFor(() => expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 5"));
    expect(updates()).toHaveLength(3);
    expect(input).toHaveValue("4");
  });

  it("adds a new product and replaces the add button with its quantity", async () => {
    window.history.replaceState({}, "", "/ru/product/7");
    items = [];
    await mount(<><CartMenu /><AddToCart id={7} name="Клавиатура" stock={5} /></>);
    const product = () => container.querySelector<HTMLElement>(".storefront-add")!;
    await waitFor(() => expect(buttons("В корзину")[0]).toBeEnabled());
    await click(buttons("В корзину")[0]);
    await waitFor(() => expect(quantityInput(product())).toHaveValue("1"));
    expect(decrease(product())).toBeDisabled();
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 1");
    expect(requests).toContainEqual({ path: "/cart/items", method: "POST", body: { productId: 7, quantity: 1 } });
    expect(cartReads()).toHaveLength(2);
  });

  it("adds a product from a catalog card and keeps its quantity in sync with the header", async () => {
    window.history.replaceState({}, "", "/ru/catalog");
    items = [];
    await mount(<><CartMenu /><ProductCard product={catalogProduct} /></>);
    const card = container.querySelector<HTMLElement>(".storefront-product")!;

    await waitFor(() => expect(buttons("В корзину")[0]).toBeEnabled());
    expect(cartReads()).toHaveLength(1);
    await click(buttons("В корзину")[0]);
    await waitFor(() => expect(quantityInput(card)).toHaveValue("1"));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 1");

    await click(increase(card));
    await waitFor(() => expect(quantityInput(card)).toHaveValue("2"));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 2");
    expect(cartReads()).toHaveLength(3);

    const input = quantityInput(card);
    await act(async () => input.focus());
    await change(input, "5");
    await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await waitFor(() => expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 5"));
    expect(input).toHaveValue("5");
    expect(increase(card)).toBeDisabled();
    expect(requests).toContainEqual({ path: "/cart/items/21", method: "PATCH", body: { quantity: 5 } });
  });

  it("restores saved quantity on failure, saves an absolute value, removes and clears with 204", async () => {
    await mount(<StorefrontCart />);
    await waitFor(() => expect(text()).toContain("246,90"));
    const input = container.querySelector<HTMLInputElement>("#cart-quantity-21")!;
    itemUpdateStatus = 400;
    await change(input, "3");
    await click(buttons("Сохранить")[0]);
    await waitFor(() => expect(text()).toContain("Не удалось сохранить количество"));
    expect(input.value).toBe("2");

    itemUpdateStatus = 200;
    await change(input, "4");
    await click(buttons("Сохранить")[0]);
    await waitFor(() => expect(text()).toContain("493,80"));
    expect(input.value).toBe("4");
    expect(requests).toContainEqual({ path: "/cart/items/21", method: "PATCH", body: { quantity: 4 } });

    await click(buttons("Удалить")[1]);
    await waitFor(() => expect(text()).not.toContain("Товар №404"));
    expect(text()).not.toContain("вошли только доступные");
    await click(buttons("Очистить корзину")[0]);
    await waitFor(() => expect(buttons("Очистить корзину")).toHaveLength(2));
    await click(buttons("Очистить корзину").at(-1)!);
    await waitFor(() => expect(text()).toContain("Корзина пуста"));
    expect(requests).toContainEqual({ path: "/cart", method: "DELETE", body: null });
    expect(cartReads()).toHaveLength(4);
  });

  it.each([404, 409, 503])("reports an unsuccessful add (%s) without changing the cart", async (status) => {
    items = [];
    addStatus = status;
    await mount(<AddToCart id={7} name="Клавиатура" stock={5} />);
    await waitFor(() => expect(buttons("В корзину")[0]).toBeEnabled());
    await click(buttons("В корзину")[0]);
    await waitFor(() => expect(container.querySelector('[role="alert"]')).toHaveTextContent(
      status === 404 ? "Товар недоступен" : status === 409 ? "Недостаточно товара" : "Не удалось обновить корзину",
    ));
    expect(buttons("В корзину")[0]).toBeEnabled();
  });

  it("drops previous owner data on identity change and shows login on an expired session", async () => {
    await mount(<><CartMenu /><StorefrontCart /></>);
    await waitFor(() => expect(text()).toContain("Клавиатура"));
    expect(cartTrigger()).toHaveAccessibleName("Корзина, количество товаров: 3");

    ownerId = 8;
    items = [];
    let finishCartRequest!: () => void;
    waitForCartResponse = new Promise((resolve) => { finishCartRequest = resolve; });
    await click(buttons("Refresh identity")[0]);
    await waitFor(() => expect(cartReads()).toHaveLength(2));
    expect(cartTrigger()).toHaveAccessibleName("Корзина");
    expect(text()).not.toContain("Клавиатура");
    await act(async () => { finishCartRequest(); });
    await waitFor(() => expect(text()).toContain("Корзина пуста"));

    // Expire the cart request between the identity check and data loading.
    ownerId = 9;
    cartStatus = 401;
    await click(buttons("Refresh identity")[0]);
    await waitFor(() => expect(links()).toContain("/ru/login?to=%2Fru%2Fcart"));
    await waitFor(() => expect(requests.some(({ path }) => path === "/auth/logout")).toBe(true));
  });

  it("loads only the expanded order and previews ten items without item pagination", async () => {
    ownerId = 7;
    await act(async () => window.history.replaceState({}, "", "/ru/account/orders?ordersPage=2&orderItemsPage=2#history"));
    await mount(<StorefrontOrders />);
    await waitFor(() => expect(text()).toContain("Заказ №81"));
    expect(text()).not.toContain("Заказ №82");
    expect(requests.some(({ path }) => path === "/orders/81")).toBe(false);
    expect(vi.mocked(fetch).mock.calls.some(([url]) => {
      const { pathname, searchParams } = new URL(String(url));
      return pathname.endsWith("/orders") && searchParams.get("page") === "2" && searchParams.get("limit") === "20";
    })).toBe(true);

    await click(container.querySelector<HTMLElement>(".ant-collapse-header")!);
    await waitFor(() => expect(text()).toContain("Клавиатура из снимка"));
    const list = container.querySelector(".storefront-cart__items")!;
    expect(list.children).toHaveLength(10);
    expect(text()).not.toContain("Позиция заказа 11");
    expect(text()).toContain("…");
    expect(links()).toContain("/ru/account/orders/81");
    expect(container.querySelectorAll(".ant-pagination")).toHaveLength(1);
    expect(window.location.search).toBe("?ordersPage=2&orderItemsPage=2");

    await click(container.querySelector<HTMLElement>('.ant-pagination-item[title="1"]')!);
    await waitFor(() => expect(text()).toContain("Заказ №82"));
    expect(window.location.search + window.location.hash).toBe("?orderItemsPage=2#history");
    await act(async () => window.history.back());
    await waitFor(() => expect(text()).toContain("Заказ №81"));
    expect(window.location.search).toBe("?ordersPage=2&orderItemsPage=2");
  });

  it("opens the full order by URL and starts on the requested item page", async () => {
    ownerId = 7;
    await act(async () => window.history.replaceState({}, "", "/ru/account/orders/81?orderItemsPage=2"));
    await mount(<StorefrontOrder id={81} />);
    await waitFor(() => expect(text()).toContain("Позиция заказа 11"));
    expect(text()).toContain("99,90");
    expect(text()).not.toContain("Клавиатура из снимка");
    expect(links()).toContain("/ru/account/orders");
    expect(requests.some(({ path }) => path === "/orders")).toBe(false);

    await mount(<StorefrontOrder id={999} />);
    await waitFor(() => expect(text()).toContain("Заказ не найден"));
  });

  it("offers a return link for guests and does not request private order data", async () => {
    ownerId = null;
    await mount(<StorefrontOrder id={81} />);
    await waitFor(() => expect(links()).toContain("/ru/login?to=%2Fru%2Faccount%2Forders%2F81"));
    expect(requests.some(({ path }) => path.startsWith("/orders"))).toBe(false);
  });

  it("allows only known return routes in the active locale", () => {
    expect(safeLoginReturn("ru", "/ru/cart")).toBe("/ru/cart");
    expect(safeLoginReturn("en", "/en/product/7")).toBe("/en/product/7");
    expect(safeLoginReturn("en", "/en/news/show/article")).toBe("/en/news/show/article");
    expect(safeLoginReturn("ru", "/ru/account/orders")).toBe("/ru/account/orders");
    expect(safeLoginReturn("ru", "/ru/account/orders/81")).toBe("/ru/account/orders/81");
    for (const path of ["/en/cart", "//example.com", "https://example.com/ru/cart", "/ru/cart\n",
      "/ru/%2F%2Fevil.example", "/ru/product/../cart", "/ru/cart?to=//evil.example", ["/ru/cart", "/ru/product/7"]]) {
      expect(safeLoginReturn("ru", path)).toBeUndefined();
    }
  });
});
