import { useEffect, useState } from 'react';
import { type ApiClient, ApiError, messageOf } from '../../api/client';
import type { Report } from '../../api/types';

const RETRY_DELAY_MS = 10_000;
const MAX_RETRIES = 6;

interface ReportState {
  report: Report | null;
  error: string | null;
  waking: boolean;
}

/** Ante un 503 reintenta durante un minuto, lo que suele tardar en despertar el worker. */
export function useReport(api: ApiClient, days: number, version: number): ReportState {
  const [state, setState] = useState<ReportState>({ report: null, error: null, waking: false });

  useEffect(() => {
    let ignore = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load(retriesLeft: number) {
      try {
        const { data } = await api.getReport(days);
        if (!ignore) setState({ report: data, error: null, waking: false });
      } catch (error) {
        if (ignore) return;
        const canRetry = error instanceof ApiError && error.status === 503 && retriesLeft > 0;
        setState((current) => ({ ...current, error: canRetry ? null : messageOf(error), waking: canRetry }));
        if (canRetry) timer = setTimeout(() => void load(retriesLeft - 1), RETRY_DELAY_MS);
      }
    }

    void load(MAX_RETRIES);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [api, days, version]);

  return state;
}
