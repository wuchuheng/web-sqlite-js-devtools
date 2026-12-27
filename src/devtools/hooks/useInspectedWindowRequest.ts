import { useCallback, useEffect, useRef, useState } from "react";
import type { ServiceResponse } from "@/devtools/services/databaseService";

export const useInspectedWindowRequest = <T>(
  request: () => Promise<ServiceResponse<T>>,
  deps: ReadonlyArray<unknown>,
  initialData: T,
  options?: { enabled?: boolean },
) => {
  const [data, setData] = useState(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const enabled = options?.enabled ?? true;
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setIsLoading(enabled);
    setError(null);
    if (!enabled) {
      return;
    }
    try {
      const response = await request();
      if (current !== generation.current || response.stale) {
        return;
      }
      setUnsupported(!!response.unsupported);
      if (response.unsupported) {
        setData(initialData);
        return;
      }
      if (!response.success) {
        throw new Error(response.error || "Request failed");
      }
      setData((previous) => response.data ?? previous);
    } catch (failure) {
      if (current === generation.current) {
        setUnsupported(false);
        setError(failure instanceof Error ? failure.message : String(failure));
      }
    } finally {
      if (current === generation.current) {
        setIsLoading(false);
      }
    }
  }, [...deps, enabled]);

  useEffect(() => {
    void load();
    return () => {
      ++generation.current;
    };
  }, [load]);

  return { data, isLoading, error, unsupported, reload: load };
};
