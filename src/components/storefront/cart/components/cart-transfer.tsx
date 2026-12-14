"use client";

import { useTranslate } from "@refinedev/core";
import { Alert, Button, Card, Modal } from "antd";
import { useState } from "react";
import { useCartSession } from "../cart-provider";

export function CartTransfer() {
  const translate = useTranslate();
  const { transfer, busy } = useCartSession();
  const { pendingMode, runningMode } = transfer;
  const [replaceOpen, setReplaceOpen] = useState(false);

  if (!transfer.available) return null;

  return (
    <div className="storefront-cart__transfer">
      <Card size="small" title={translate("cart.transfer.title")}>
        {transfer.otherAccount && <p>{translate("cart.transfer.otherAccount")}</p>}
        <div className="storefront-cart__transfer-actions">
          {!transfer.otherAccount && (pendingMode ? (
            <Button type="primary" loading={!!runningMode} disabled={busy && !runningMode}
              onClick={() => void transfer.run(pendingMode)}>
              {translate(runningMode ? "cart.transfer." + runningMode : "cart.transfer.retry")}
            </Button>
          ) : (
            <>
              <Button type="primary" disabled={busy} onClick={() => void transfer.run("merge")}>
                {translate("cart.transfer.merge")}
              </Button>
              <Button disabled={busy} onClick={() => setReplaceOpen(true)}>
                {translate("cart.transfer.replace")}
              </Button>
              <Modal open={replaceOpen} destroyOnHidden
                title={translate("cart.transfer.replaceConfirm")}
                okText={translate("cart.transfer.replace")} cancelText={translate("cart.cancel")}
                okButtonProps={{ danger: true, disabled: busy }}
                onCancel={() => setReplaceOpen(false)}
                onOk={() => {
                  setReplaceOpen(false);
                  void transfer.run("replace");
                }}>
                <p>{translate("cart.transfer.replaceDescription")}</p>
              </Modal>
            </>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function CartTransferStatus() {
  const translate = useTranslate();
  const { transfer: { status } } = useCartSession();

  if (!status) return null;

  const unavailable = status.result?.unavailable ?? [];
  const resultKey = status.result && (unavailable.length
    ? status.result.transferred.length ? "partial" : "unavailable"
    : "success");

  return (
    <div className="storefront-cart__transfer">
      {status.error && <Alert type="error" showIcon message={translate(status.error)} />}
      {resultKey && (
        <Alert type={unavailable.length ? "warning" : "success"} showIcon message={translate("cart.transfer." + resultKey)}
          description={unavailable.length ? (
            <ul>
              {unavailable.map((id) => <li key={id}>{translate("cart.productNumber", { id })}</li>)}
            </ul>
          ) : undefined} />
      )}
    </div>
  );
}
