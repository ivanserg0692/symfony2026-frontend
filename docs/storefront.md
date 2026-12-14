# Storefront Guide

**English** | [Русский](storefront.ru.md) · [Frontend README](../README.md)

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Catalog, search, filters, and pagination](#catalog-search-filters-and-pagination)
- [Product details](#product-details)
- [Guest cart](#guest-cart)
- [Sign-in and registration](#sign-in-and-registration)
- [Moving the guest cart after sign-in](#moving-the-guest-cart-after-sign-in)
- [Account cart](#account-cart)
- [Checkout](#checkout)
- [Order confirmation](#order-confirmation)
- [Order history](#order-history)
- [Order details](#order-details)

<!-- END doctoc generated TOC please keep comment here to allow auto update -->

## Catalog, search, filters, and pagination

Open **Catalog** from the store header. Enter a search term in the header or narrow the results by category, price range, and availability. Select **Apply** to update the results or **Reset** to clear the filters. The price range checks the product's available prices, so the price shown on a product card can differ from the matching price. Use the pagination below the results to move through the catalog. Search, filters, and page are kept in the URL.

![Catalog and filter panel in Dev](images/storefront/catalog.jpg)

![Search results filtered for in-stock products](images/storefront/catalog-search-filters.jpg)

![Second page of the filtered results](images/storefront/catalog-pagination.jpg)

## Product details

Open a product from the catalog to see its name, image, price, availability, and description where these data are available. When the product can be purchased, add it to the cart from its page. The product page reflects the quantity already saved in the cart.

![Product details in Dev](images/storefront/product.jpg)

## Guest cart

Add a product while signed out and open the cart from the store header. On the full cart page, change the quantity and save it, or remove a product. The browser keeps the guest cart. Sign in to proceed to checkout.

![Guest cart with one product](images/storefront/guest-cart.jpg)

## Sign-in and registration

Sign in with an existing account using its email and password. The sign-in form uses Turnstile. If you came from the guest cart, the sign-in flow returns you to the cart. The registration route has a form scaffold. Creating a customer account through the storefront is currently unavailable.

![Sign-in form in Dev](images/storefront/login.jpg)

![Registration form scaffold in Dev](images/storefront/registration-placeholder.jpg)

## Moving the guest cart after sign-in

If you sign in with products in the guest cart, open the full cart to choose what to do with them. You can merge available products into the account cart, replace the account cart with the guest cart, or keep the account cart and leave guest products for later. The storefront validates availability before replacing the account cart. Products that could not be transferred remain in the guest cart.

![Guest cart and account cart with transfer options](images/storefront/guest-cart-transfer.jpg)

## Account cart

Review the products and estimated total on the full cart page. Save quantity changes or remove products before selecting **Checkout**. The cart shows 10 positions per page and the estimate covers all positions.

![Account cart with products and an estimated total](images/storefront/account-cart.jpg)

## Checkout

Open checkout from a nonempty account cart. Review the products and estimated total, then select **Create order**. You can edit quantities and remove products on this screen. The estimate updates after a saved change. Pending saves or unsaved quantities anywhere in the cart prevent order creation. Payment and delivery are currently unavailable in checkout.

![Checkout with editable products and an estimated total](images/storefront/checkout.jpg)

## Order confirmation

After creation, checkout shows the order number, status, and a read-only list of purchased products at their saved prices. Select **Open order** to go to the permanent order page, or return to the catalog.

![Confirmation for test order 200289](images/storefront/order-confirmation.jpg)

## Order history

Open **My orders** from the account menu. Each row shows the number, order date and time in the browser's time zone, status, and final total. Expand a row to see a preview of up to 10 positions. An ellipsis indicates more positions. Use the details link for the complete order. History pagination is stored in the URL as `ordersPage`.

![Order history with an expanded product preview](images/storefront/order-history.jpg)

## Order details

Open an order from history or the confirmation page. The page shows the status, date and time, subtotal, discount, final total, and the complete read-only list of products. Product names and images come from the snapshots saved at the time of purchase. The item list shows 10 positions per page and uses `orderItemsPage` in the URL.

![Order details with totals and purchased products](images/storefront/order-detail.jpg)
