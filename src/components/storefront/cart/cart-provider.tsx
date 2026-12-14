"use client";

import { useGetIdentity } from "@refinedev/core";
import { createContext, useContext, useRef, useState, type PropsWithChildren } from "react";
import { useAccountCart } from "./hooks/use-account-cart";
import { useGuestCart, useGuestCartSnapshot } from "./hooks/use-guest-cart";
import { useGuestCartTransfer } from "./hooks/use-guest-cart-transfer";

function useCartState() {
  const identity = useGetIdentity<{ id?: number } | null>({
    queryOptions: { refetchOnMount: "always" },
  });
  const ownerId = identity.data?.id;
  const checkingIdentity = identity.isFetching;
  const guestSnapshot = useGuestCartSnapshot();
  const guestCart = useGuestCart(guestSnapshot);
  const accountCart = useAccountCart(ownerId, checkingIdentity);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  function startMutation() {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    return true;
  }

  function finishMutation() {
    pending.current = false;
    setBusy(false);
  }

  const transfer = useGuestCartTransfer(
    checkingIdentity ? undefined : ownerId, guestSnapshot.state, startMutation, finishMutation, accountCart.refetch,
  );

  const cart = ownerId ? accountCart : guestCart;

  return {
    ownerId, checkingIdentity, cart, guestCart, busy, startMutation, finishMutation, transfer,
  };
}

const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);

export function CartProvider({ children }: PropsWithChildren) {
  const state = useCartState();
  return <CartContext.Provider value={state}>{children}</CartContext.Provider>;
}

export function useCartSession() {
  const state = useContext(CartContext);
  if (!state) throw new Error("CartProvider is required");
  return state;
}
