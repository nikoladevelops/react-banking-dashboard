import type { ErrorDetail } from "./errors.js";

export interface PageMeta {
  limit: number;
  offset: number;
  total: number;
}

export interface ApiResponse<T = null> {
  success: boolean;
  data?: T;
  meta?: PageMeta;
  errorCode?: string;
  details?: ErrorDetail[];
  requestId?: string;
}

export const successResponse = <T>(data: T, meta?: PageMeta): ApiResponse<T> =>
  meta ? { success: true, data, meta } : { success: true, data };

export const errorResponse = (
  errorCode: string,
  extra: { details?: ErrorDetail[]; requestId?: string } = {},
): ApiResponse => ({
  success: false,
  errorCode,
  ...(extra.details?.length ? { details: extra.details } : {}),
  ...(extra.requestId ? { requestId: extra.requestId } : {}),
});
