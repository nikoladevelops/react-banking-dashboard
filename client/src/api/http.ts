import api from "./axiosInstance";
import type { ApiResponse, Page } from "../types/api";

type Params = Record<string, string | number | boolean | undefined>;

export async function getData<T>(url: string, params?: Params): Promise<T> {
  const res = await api.get<ApiResponse<T>>(url, { params });
  return res.data.data as T;
}

export async function getPage<T>(
  url: string,
  params?: Params,
): Promise<Page<T>> {
  const res = await api.get<ApiResponse<T[]>>(url, { params });
  return { items: res.data.data ?? [], total: res.data.meta?.total ?? 0 };
}

export async function send<T>(
  method: "post" | "patch" | "delete",
  url: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await api.request<ApiResponse<T>>({
    method,
    url,
    data: body,
    ...(headers ? { headers } : {}),
  });
  return res.data.data as T;
}
