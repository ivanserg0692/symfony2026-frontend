"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";

export function useUrlPage(pageParam?: string, lastPage?: number) {
  const searchParams = useSearchParams();
  const rawPage = pageParam ? searchParams.get(pageParam) : null;
  const requestedPage = rawPage !== null && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : 1;
  const currentPage = Number.isSafeInteger(requestedPage) ? Math.min(requestedPage, lastPage ?? requestedPage) : 1;

  const changePage = useCallback((page: number, replace = false) => {
    if (!pageParam) return;
    const url = new URL(window.location.href);
    const currentValue = url.searchParams.get(pageParam);
    const nextValue = page === 1 ? null : String(page);
    if (currentValue === nextValue || (replace && currentValue !== rawPage)) return;

    if (nextValue === null) url.searchParams.delete(pageParam);
    else url.searchParams.set(pageParam, nextValue);
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, [pageParam, rawPage]);

  useEffect(() => changePage(currentPage, true), [changePage, currentPage]);

  return { currentPage, changePage };
}
