# Frontend

**English** | [Русский](README.ru.md)

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Backend Repository](#backend-repository)
- [Architecture](#architecture)
  - [API Client Lifecycle](#api-client-lifecycle)
- [Features](#features)
  - [Storefront](#storefront)
  - [News, Notifications, and Shared Features](#news-notifications-and-shared-features)
- [Storefront Screenshots](#storefront-screenshots)
  - [Catalog and filters](#catalog-and-filters)
  - [Product details](#product-details)
  - [Guest cart](#guest-cart)
  - [Checkout](#checkout)
- [News and Notification Screenshots](#news-and-notification-screenshots)
  - [News List](#news-list)
  - [Notification Bell](#notification-bell)
  - [Notification List](#notification-list)
- [Development](#development)
- [Build](#build)

<!-- END doctoc generated TOC please keep comment here to allow auto update -->

The Symfony frontend combines an online storefront with news and notification screens. It uses Next.js, Refine, Ant Design, and a shared client for authenticated API requests.

[Storefront guide](docs/storefront.md) · [API analysis, page map, visual references, and light/dark prototypes](docs/design/README.md)

## Backend Repository

Backend API repository: [ivanserg0692/symfony2026](https://github.com/ivanserg0692/symfony2026).

## Architecture

Refine is the application foundation. It provides the resource model, router integration, data fetching contracts, authentication lifecycle, i18n integration, and common admin UI patterns. The app configures Refine in `src/app/providers.tsx` and registers the `news` and `notification` resources there.

The API integration is implemented through project providers:

- `dataProvider` maps Refine CRUD calls to Symfony API endpoints and converts pagination, sorting, and filters into query parameters;
- `authProviderClient` handles login, logout, authentication checks, permissions, and user identity through the API;
- `i18nProvider` connects Refine translations to the local Russian and English dictionaries;
- theme, keyboard, and devtools providers wrap Refine as UI and development infrastructure.

`src/lib/api-client.ts` is the shared HTTP client used by providers and custom components. It builds API URLs, sends requests with cookies, attaches CSRF headers only when requested, refreshes the session after eligible `401` responses, retries CSRF failures once with a fresh token, and returns parsed JSON, text, or empty responses.

### API Client Lifecycle

<!-- plantuml src="docs/plantuml/api-client-lifecycle.puml" alt="Frontend API client lifecycle" out="docs/images/plantuml/api-client-lifecycle.png" -->
![Frontend API client lifecycle](docs/images/plantuml/api-client-lifecycle.png)
<!-- /plantuml -->

## Features

### Storefront

- catalog search with filters and pagination, plus individual product pages;
- guest and account carts with transfer options after sign-in;
- checkout, order confirmation, order history, and order details.

### News, Notifications, and Shared Features

- localized routing for Russian and English pages;
- authentication pages for login, registration, and password recovery;
- news listing and detail pages;
- site layout with Ant Design navigation, breadcrumbs, theme support, and a notification bell;
- notification popover with unread count, refresh, mark-as-read, delete, and clear-all actions;
- dedicated notifications page with pagination, sorting, status display, and row actions;
- API client with session refresh support and explicit CSRF handling for mutations;
- unit tests for behavior-sensitive API client logic.

## Storefront Screenshots

### Catalog and filters

![Catalog and filters](docs/images/storefront/catalog.jpg)

### Product details

![Product details](docs/images/storefront/product.jpg)

### Guest cart

![Guest cart](docs/images/storefront/guest-cart.jpg)

### Checkout

![Checkout](docs/images/storefront/checkout.jpg)

[See the full storefront guide](docs/storefront.md).

## News and Notification Screenshots

### News List

![News list](docs/images/news_list.png)

### Notification Bell

![Notification bell popover](docs/images/notification_area.png)

### Notification List

![Notification list](docs/images/notification_list.png)

## Development

Install dependencies before running frontend commands:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Run unit tests:

```bash
npm run test
```

Run one unit test file:

```bash
npm run test -- tests/unit/lib/api-client.test.ts
```

Run TypeScript checks without building the frontend:

```bash
./node_modules/.bin/tsc --noEmit
```

## Build

Production build and start scripts are available when needed:

```bash
npm run build
npm run start
```
