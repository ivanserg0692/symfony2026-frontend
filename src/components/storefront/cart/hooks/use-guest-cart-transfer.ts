"use client";

import { useState } from "react";
import { transferGuestCart } from "@/providers/data-provider/cart";
import type { CartTransferMode, CartTransferResult } from "@/types/cart";
import { newGuestId, readGuestCart, withGuestCartLock, writeGuestCart, type GuestCart, type GuestTransfer } from "../guest-cart-storage";

type TransferStatus = {
  ownerId: number;
  error?: "cart.transfer.failed" | "cart.transfer.otherAccount";
  result?: CartTransferResult;
};

export function useGuestCartTransfer(
  ownerId: number | undefined,
  guestState: GuestCart | undefined,
  startMutation: () => boolean,
  finishMutation: () => void,
  refresh: () => Promise<void>,
) {
  const [status, setStatus] = useState<TransferStatus>();
  const [runningMode, setRunningMode] = useState<CartTransferMode>();

  async function run(mode: CartTransferMode) {
    if (!ownerId || !startMutation()) return;
    setRunningMode(mode);
    setStatus(undefined);

    try {
      const operation = await withGuestCartLock(() => {
        const current = readGuestCart();
        if (current.transfer) return current.transfer;
        if (!current.items.length) return;

        const items = current.items.map(({ productId, quantity, lineId }) => ({ productId, quantity, lineId }));
        const transfer = { ownerId, mode, operationId: newGuestId(), items };
        // Persist before the request so a reload can replay the same operation.
        writeGuestCart({ ...current, transfer });
        return transfer;
      });
      if (!operation) return;
      if (operation.ownerId !== ownerId) {
        setStatus({ ownerId, error: "cart.transfer.otherAccount" });
        return;
      }

      const { operationId, mode: transferMode, items } = operation;
      try {
        const result = await transferGuestCart({
          operationId,
          mode: transferMode,
          items: items.map(({ productId, quantity }) => ({ productId, quantity })),
        });
        await withGuestCartLock(() => {
          const current = readGuestCart();
          writeGuestCart(applyTransferResult(current, operation, result));
        });
        setStatus({ ownerId, result });
      } finally {
        await refresh();
      }
    } catch {
      setStatus({ ownerId, error: "cart.transfer.failed" });
    } finally {
      setRunningMode(undefined);
      finishMutation();
    }
  }

  return {
    available: !!ownerId && !!(guestState?.items.length || guestState?.transfer),
    otherAccount: !!ownerId && !!guestState?.transfer && guestState.transfer.ownerId !== ownerId,
    pendingMode: guestState?.transfer?.mode,
    runningMode,
    status: status?.ownerId === ownerId ? status : undefined,
    run,
  };
}

function applyTransferResult(
  current: GuestCart,
  operation: GuestTransfer,
  result: CartTransferResult,
): GuestCart {
  if (current.transfer?.operationId !== operation.operationId) return current;

  const moved = new Set(result.transferred);
  const sent = new Map(operation.items.map((item) => [item.lineId, item]));
  const items = current.items.flatMap((item) => {
    const transferred = sent.get(item.lineId);
    if (!transferred || !moved.has(transferred.productId)) return [item];

    const quantity = item.quantity - transferred.quantity;
    return quantity > 0 ? [{ ...item, quantity, updatedAt: new Date().toISOString() }] : [];
  });
  return { items };
}
