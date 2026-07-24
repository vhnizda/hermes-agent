import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, CalendarDays, MessageSquare, RefreshCw } from "lucide-react";

import { Badge } from "@nous-research/ui/ui/components/badge";
import { Button } from "@nous-research/ui/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@nous-research/ui/ui/components/card";
import { Spinner } from "@nous-research/ui/ui/components/spinner";

import { getMemoryWikiDay, getMemoryWikiDays } from "@/features/memory-wiki/api";
import {
  mergeMemoryWikiDayDetailPages,
  reconcileSelectedMemoryWikiDate,
  type MemoryWikiDay,
  type MemoryWikiDayDetail,
} from "@/features/memory-wiki/model";
import { useProfileScope } from "@/contexts/useProfileScope";
import {
  beginRequest,
  invalidateRequests,
  isCurrentRequest,
  settleRequest,
  type RequestGenerationState,
} from "@/lib/request-generation";
import { sessionDeepLinkLocation } from "@/lib/session-deep-link";
import { cn } from "@/lib/utils";

function formatDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString();
}

function DayButton({
  day,
  selected,
  onSelect,
}: {
  day: MemoryWikiDay;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "w-full rounded-md border px-3 py-2 text-left transition-colors",
        selected
          ? "border-primary/50 bg-primary/[0.08]"
          : "border-border hover:border-primary/30 hover:bg-muted/40",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">
          {formatDay(day.date)}
        </span>
        <Badge tone="secondary" className="text-xs tabular-nums">
          {day.session_count}
        </Badge>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">
        {day.message_count} messages · {day.sources.join(", ") || "local"}
      </div>
    </button>
  );
}

export function MemoryWikiError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      {message}
    </div>
  );
}

export function MemoryWikiLoadingStatus({
  refreshing = false,
}: {
  refreshing?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex justify-center gap-2 py-3"
    >
      <Spinner className="text-primary" />
      <span className="text-sm text-muted-foreground">
        {refreshing ? "Refreshing daily logs…" : "Loading daily logs…"}
      </span>
    </div>
  );
}

export function MemoryWikiTruncationWarning({ scanLimit }: { scanLimit: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning"
    >
      Memory Wiki reached the bounded scan limit of {scanLimit.toLocaleString()} rows
      before proving this day is complete. The sessions shown are the entries found
      within that scan window, not a complete-day total.
    </div>
  );
}

function MemoryWikiWorkspace({ profile }: { profile: string }) {
  const [days, setDays] = useState<MemoryWikiDay[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [detail, setDetail] = useState<MemoryWikiDayDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detailReloadGeneration, setDetailReloadGeneration] = useState(0);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const selectedDateRef = useRef<string | null>(null);
  const daysRequestRef = useRef<RequestGenerationState>({ generation: 0, loading: false });
  const detailRequestRef = useRef<RequestGenerationState>({ generation: 0, loading: false });

  const selectDate = useCallback((date: string | null) => {
    if (selectedDateRef.current === date) return;
    selectedDateRef.current = date;
    detailRequestRef.current = invalidateRequests(detailRequestRef.current);
    setDetailLoading(false);
    setLoadingMore(false);
    setDetailError(null);
    setDetail(null);
    setSelectedDate(date);
  }, []);

  const loadDays = useCallback(() => {
    const started = beginRequest(daysRequestRef.current);
    daysRequestRef.current = started.state;
    setLoading(true);
    setDaysError(null);
    getMemoryWikiDays(90)
      .then((response) => {
        if (!isCurrentRequest(daysRequestRef.current, started.requestGeneration)) return;
        setDays(response.days);
        const reconciled = reconcileSelectedMemoryWikiDate(
          selectedDateRef.current,
          response.days,
        );
        if (reconciled.reloadDetail) {
          detailRequestRef.current = invalidateRequests(detailRequestRef.current);
          setLoadingMore(false);
          setDetailReloadGeneration((generation) => generation + 1);
        } else {
          selectDate(reconciled.date);
        }
      })
      .catch((reason) => {
        if (isCurrentRequest(daysRequestRef.current, started.requestGeneration)) {
          setDaysError(String(reason));
        }
      })
      .finally(() => {
        const settled = settleRequest(daysRequestRef.current, started.requestGeneration);
        if (settled !== daysRequestRef.current) {
          daysRequestRef.current = settled;
          setLoading(false);
        }
      });
  }, [selectDate]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) loadDays();
    });
    return () => {
      cancelled = true;
    };
  }, [loadDays]);

  useEffect(() => {
    if (!selectedDate) return;
    const started = beginRequest(detailRequestRef.current);
    detailRequestRef.current = started.state;
    queueMicrotask(() => {
      if (!isCurrentRequest(detailRequestRef.current, started.requestGeneration)) return;
      setDetail(null);
      setDetailLoading(true);
      setDetailError(null);
      getMemoryWikiDay(selectedDate)
        .then((response) => {
          if (isCurrentRequest(detailRequestRef.current, started.requestGeneration)) {
            setDetail(response);
          }
        })
        .catch((reason) => {
          if (isCurrentRequest(detailRequestRef.current, started.requestGeneration)) {
            setDetail(null);
            setDetailError(String(reason));
          }
        })
        .finally(() => {
          const settled = settleRequest(detailRequestRef.current, started.requestGeneration);
          if (settled !== detailRequestRef.current) {
            detailRequestRef.current = settled;
            setDetailLoading(false);
          }
        });
    });
    return () => {
      detailRequestRef.current = invalidateRequests(detailRequestRef.current);
    };
  }, [selectedDate, detailReloadGeneration]);

  const loadMore = useCallback(() => {
    if (!selectedDate || !detail || !detail.pagination.has_more || loadingMore) return;
    const offset = detail.pagination.offset + detail.pagination.returned;
    const started = beginRequest(detailRequestRef.current);
    detailRequestRef.current = started.state;
    setLoadingMore(true);
    setDetailError(null);
    getMemoryWikiDay(selectedDate, detail.pagination.limit, offset)
      .then((response) => {
        if (!isCurrentRequest(detailRequestRef.current, started.requestGeneration)) return;
        setDetail((current) =>
          current ? mergeMemoryWikiDayDetailPages(current, response) : response,
        );
      })
      .catch((reason) => {
        if (isCurrentRequest(detailRequestRef.current, started.requestGeneration)) {
          setDetailError(String(reason));
        }
      })
      .finally(() => {
        const settled = settleRequest(
          detailRequestRef.current,
          started.requestGeneration,
        );
        if (settled !== detailRequestRef.current) {
          detailRequestRef.current = settled;
          setLoadingMore(false);
        }
      });
  }, [detail, loadingMore, selectedDate]);

  useEffect(
    () => () => {
      daysRequestRef.current = invalidateRequests(daysRequestRef.current);
      detailRequestRef.current = invalidateRequests(detailRequestRef.current);
    },
    [],
  );

  const error = daysError ?? detailError;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-semibold text-foreground">Memory Wiki</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Read-only session history grouped into deterministic UTC daily logs.
          </p>
        </div>
        <Button
          outlined
          size="sm"
          onClick={loadDays}
          disabled={loading}
          prefix={loading ? <Spinner /> : <RefreshCw />}
        >
          Refresh
        </Button>
      </div>

      {error && <MemoryWikiError message={error} />}
      {loading && days.length > 0 && <MemoryWikiLoadingStatus refreshing />}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4" />
              Daily Logs
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading && days.length === 0 ? (
              <MemoryWikiLoadingStatus />
            ) : days.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No restored session history is available yet.
              </p>
            ) : (
              <div className="max-h-[68vh] space-y-2 overflow-y-auto pr-1">
                {days.map((day) => (
                  <DayButton
                    key={day.date}
                    day={day}
                    selected={day.date === selectedDate}
                    onSelect={() => selectDate(day.date)}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{selectedDate ? formatDay(selectedDate) : "Select a day"}</CardTitle>
          </CardHeader>
          <CardContent>
            {detailLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="flex justify-center gap-2 py-16"
              >
                <Spinner className="text-primary" />
                <span className="text-sm text-muted-foreground">
                  Loading daily log…
                </span>
              </div>
            ) : !detail ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Choose a daily log to inspect its session evidence.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge tone="secondary">{detail.summary.session_count} sessions</Badge>
                  <Badge tone="secondary">{detail.summary.message_count} messages</Badge>
                  {detail.summary.sources.map((source) => (
                    <Badge key={source} tone="outline">
                      {source}
                    </Badge>
                  ))}
                </div>
                {detail.pagination.truncated && (
                  <MemoryWikiTruncationWarning scanLimit={detail.pagination.scan_limit} />
                )}

                <div className="space-y-3">
                  {detail.sessions.map((session) => (
                    <Link
                      key={session.id}
                      to={sessionDeepLinkLocation(session.id, profile)}
                      className="block rounded-md border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/30"
                    >
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-foreground">
                            {session.title || session.id}
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {session.preview || "No message preview"}
                          </div>
                        </div>
                        <Badge tone="outline" className="shrink-0 text-xs">
                          {session.source || "local"}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" />
                          {session.message_count}
                        </span>
                        <span>{formatTimestamp(session.last_active)}</span>
                        {session.model && <span>{session.model}</span>}
                      </div>
                    </Link>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span aria-live="polite">
                    {detail.pagination.truncated
                      ? `Showing ${detail.sessions.length} sessions found in the first ${detail.pagination.scan_limit.toLocaleString()} scanned rows`
                      : `Showing ${detail.sessions.length} of ${detail.pagination.total} sessions`}
                  </span>
                  {detail.pagination.has_more && (
                    <Button
                      outlined
                      size="sm"
                      onClick={loadMore}
                      disabled={loadingMore}
                      prefix={loadingMore ? <Spinner /> : undefined}
                    >
                      {loadingMore ? "Loading more…" : "Load more"}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function MemoryWikiPage() {
  const { profile } = useProfileScope();

  return <MemoryWikiWorkspace key={profile} profile={profile} />;
}
