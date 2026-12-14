import { afterEach, describe, expect, it, vi } from "vitest";
import { cartDataProvider, transferGuestCart } from "../../../src/providers/data-provider/cart";
import { API_URL, ApiError } from "../../../src/lib/api-client";
import type { AddCartItem, Cart, CartItem, CartTransferRequest, UpdateCartItem } from "../../../src/types/cart";
import { json, mockApi } from "./api-mock";

describe("cartDataProvider API contracts", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists cart positions via GET /cart and clears the cart with a custom HTTP 204", async () => {
    const cart: Cart = { id: null, status: null, createdAt: null, updatedAt: null, items: [] };
    const item: CartItem = { id: 99, catalogElementId: 10, quantity: 3, sort: 1, createdAt: "now", updatedAt: "now" };
    const fetchMock = mockApi(() => json({ ...cart, items: [item] }));
    await expect(cartDataProvider.getList<CartItem>({ resource: "cart/items" }))
      .resolves.toEqual({ data: [item], total: 1 });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${API_URL}/cart`, expect.objectContaining({ cache: "no-store" }));
    mockApi(() => json(cart));
    await expect(cartDataProvider.getList<CartItem>({ resource: "cart/items" }))
      .resolves.toEqual({ data: [], total: 0 });
    const clearCart = mockApi(() => new Response(null, { status: 204 }));
    await expect(cartDataProvider.custom!<void>({ url: "/cart", method: "delete" })).resolves.toEqual({ data: undefined });
    expect(clearCart).toHaveBeenLastCalledWith(`${API_URL}/cart`, expect.objectContaining({
      method: "DELETE", cache: "no-store",
    }));
  });

  it("adds and updates cart positions using different ids and quantity semantics", async () => {
    const item: CartItem = { id: 99, catalogElementId: 10, quantity: 3, sort: 1, createdAt: "now", updatedAt: "now" };
    let fetchMock = mockApi(() => json(item, 201));
    await expect(cartDataProvider.create<CartItem, AddCartItem>({ resource: "cart/items", variables: { productId: 10, quantity: 2 } }))
      .resolves.toEqual({ data: item });
    expect(fetchMock).toHaveBeenLastCalledWith(`${API_URL}/cart/items`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ productId: 10, quantity: 2 }), credentials: "include", cache: "no-store",
    }));
    fetchMock = mockApi(() => json({ ...item, quantity: 5 }));
    await cartDataProvider.update<CartItem, UpdateCartItem>({ resource: "cart/items", id: 99, variables: { quantity: 5 } });
    expect(fetchMock).toHaveBeenLastCalledWith(`${API_URL}/cart/items/99`, expect.objectContaining({
      method: "PATCH", body: '{"quantity":5}', cache: "no-store",
    }));
    const headers = (fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1].headers as Headers;
    expect(headers.get("X-CSRF-TOKEN")).toBe("csrf");
  });

  it("returns the deleted cart item id after HTTP 204", async () => {
    const fetchMock = mockApi(() => new Response(null, { status: 204 }));
    await expect(cartDataProvider.deleteOne({ resource: "cart/items", id: 99 })).resolves.toEqual({ data: { id: 99 } });
    expect(fetchMock).toHaveBeenLastCalledWith(`${API_URL}/cart/items/99`, expect.objectContaining({
      method: "DELETE", cache: "no-store",
    }));
  });

  it("transfers a guest cart with the cart cache policy", async () => {
    const request: CartTransferRequest = {
      operationId: "transfer-operation", mode: "merge", items: [{ productId: 10, quantity: 2 }],
    };
    const result = { transferred: [10], unavailable: [] };
    const fetchMock = mockApi(() => json(result));

    await expect(transferGuestCart(request)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenLastCalledWith(`${API_URL}/cart/transfer`, expect.objectContaining({
      method: "POST", body: JSON.stringify(request), cache: "no-store",
    }));
  });

  it("propagates stock conflicts with Refine's statusCode and the original body", async () => {
    const body = { message: "Not enough stock", productId: 10, requestedQuantity: 5, availableQuantity: 2 };
    mockApi(() => json(body, 409));
    const error = await cartDataProvider.create({ resource: "cart/items", variables: { productId: 10, quantity: 5 } }).catch((error) => error);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, statusCode: 409, body });
  });
});
