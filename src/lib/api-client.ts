export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8001/api/v1";

type ApiQueryScalar = string | number | boolean;
export type ApiQuery = Record<
  string,
  ApiQueryScalar | readonly ApiQueryScalar[] | null | undefined
>;

type CsrfToken = {
  token: string;
  token_id: string;
  header_name: string;
  cookie_name: string;
};

type CsrfTokenId = "authenticate" | "api_mutation";

type ApiFetchOptions = RequestInit & {
  csrf?: boolean | CsrfTokenId;
  skipAuthRefresh?: boolean;
};

type ApiFetchState = {
  csrfRetried?: boolean;
};

export class ApiError extends Error {
  get statusCode() {
    return this.status;
  }

  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class ApiClient {
  private csrfTokenCache: CsrfToken | null = null;
  private refreshPromise: Promise<void> | null = null;

  constructor(private readonly apiUrl: string) {}

  buildApiUrl(
    path: string,
    query?: ApiQuery,
  ) {
    const url = new URL(
      `${this.apiUrl}${path.startsWith("/") ? path : `/${path}`}`,
    );

    Object.entries(query ?? {}).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        const arrayKey = `${key}[]`;
        url.searchParams.delete(key);
        url.searchParams.delete(arrayKey);
        value.forEach((item) => url.searchParams.append(arrayKey, String(item)));
      } else if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });

    return url.toString();
  }

  fetch<T>(path: string, init: ApiFetchOptions = {}): Promise<T> {
    return this.fetchInternal<T>(path, init);
  }

  async getCsrfToken(
    id: CsrfTokenId,
    options: { forceRefresh?: boolean } = {},
  ) {
    if (!options.forceRefresh) {
      const cachedToken = this.csrfTokenCache;

      if (cachedToken?.token_id === id) {
        return cachedToken;
      }
    }

    const token = await this.fetch<CsrfToken>(`/auth/csrf?id=${id}`, {
      skipAuthRefresh: true,
    });
    this.csrfTokenCache = token;

    return token;
  }

  private async fetchInternal<T>(
    path: string,
    init: ApiFetchOptions = {},
    state: ApiFetchState = {},
  ): Promise<T> {
    const { csrf, skipAuthRefresh, ...requestInit } = init;
    const headers = new Headers(requestInit.headers);
    const csrfTokenId = csrf === true ? "api_mutation" : csrf || null;

    if (csrfTokenId) {
      const csrfToken = await this.getCsrfToken(csrfTokenId);

      headers.set(csrfToken.header_name, csrfToken.token);
    }

    if (!headers.has("Content-Type") && requestInit.body) {
      headers.set("Content-Type", "application/json");
    }

    const url = path.startsWith("http://") || path.startsWith("https://")
      ? path
      : this.buildApiUrl(path);

    const gateway = this.apiUrl.replace(/\/$/, "");
    const cartRequest = url.startsWith(`${gateway}/`) &&
      /^\/cart(?:\/transfer|\/items(?:\/\d+)?)?$/.test(new URL(url).pathname.slice(new URL(gateway).pathname.length));
    const destination = cartRequest && process.env.NODE_ENV === "development" && typeof window !== "undefined"
      ? new URL(`/api/v1${url.slice(gateway.length)}`, window.location.origin).toString()
      : url;

    const response = await fetch(destination, {
      ...requestInit,
      ...(cartRequest ? { cache: "no-store" } : {}),
      headers,
      credentials: "include",
    });

    const body = await this.parseResponseBody(response);

    if (!response.ok) {
      const error = this.createApiError(response, body);

      if (csrfTokenId && !state.csrfRetried && this.isCsrfError(error)) {
        this.csrfTokenCache = null;

        return this.fetchInternal<T>(
          path,
          {
            ...requestInit,
            csrf,
            headers: requestInit.headers,
            skipAuthRefresh,
          },
          {
            ...state,
            csrfRetried: true,
          },
        );
      }

      if (
        response.status === 401 &&
        !skipAuthRefresh &&
        this.shouldTryAuthRefresh(url)
      ) {
        await this.refreshAccessToken();

        return this.fetchInternal<T>(
          path,
          {
            ...requestInit,
            csrf,
            headers,
            skipAuthRefresh: true,
          },
          state,
        );
      }

      throw error;
    }

    return body as T;
  }

  private async refreshAccessToken() {
    this.refreshPromise ??= (async () => {
      await this.fetch("/auth/refresh", {
        method: "POST",
        csrf: true,
        skipAuthRefresh: true,
      });
    })();

    try {
      await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  private async parseResponseBody(response: Response) {
    if (response.status === 204) {
      return undefined;
    }

    const contentType = response.headers.get("Content-Type") ?? "";

    const text = await response.text();
    if (!text) {
      return undefined;
    }
    if (contentType.includes("application/json") || contentType.includes("+json")) {
      try {
        return JSON.parse(text) as unknown;
      } catch (error) {
        if (response.ok) {
          throw error;
        }
      }
    }
    return text;
  }

  private createApiError(response: Response, body: unknown) {
    const fields = typeof body === "object" && body !== null
      ? body as Record<string, unknown>
      : {};
    const message = [fields.message, fields.detail, fields.error, fields.title, body]
      .find((value): value is string => typeof value === "string" && value.length > 0)
      ?? (response.statusText || `HTTP ${response.status}`);

    return new ApiError(message, response.status, body);
  }

  private shouldTryAuthRefresh(url: string) {
    const pathname = new URL(url).pathname;

    return ![
      "/api/v1/auth/csrf",
      "/api/v1/auth/login",
      "/api/v1/auth/logout",
      "/api/v1/auth/refresh",
    ].includes(pathname);
  }

  private isCsrfError(error: unknown) {
    if (!(error instanceof ApiError)) {
      return false;
    }

    if (error.status !== 400 && error.status !== 403) {
      return false;
    }

    return error.message.toLowerCase().includes("csrf");
  }
}

export const createApiClient = () => new ApiClient(API_URL);

export const buildApiUrl = (
  path: string,
  query?: ApiQuery,
) => createApiClient().buildApiUrl(path, query);

export const apiFetch = async <T>(
  path: string,
  init: ApiFetchOptions = {},
): Promise<T> => createApiClient().fetch<T>(path, init);

export const getCsrfToken = (
  id: CsrfTokenId,
  options: { forceRefresh?: boolean } = {},
) => createApiClient().getCsrfToken(id, options);
