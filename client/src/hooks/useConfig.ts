import { useQuery } from "@tanstack/react-query";
import { getData } from "../api/http";
import type { PublicConfig } from "../types/api";

export const usePublicConfig = () =>
  useQuery({
    queryKey: ["config"],
    queryFn: () => getData<PublicConfig>("/config"),
    staleTime: Infinity,
  });
