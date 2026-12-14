import { PublicationList } from "../../shared/ui/Publications";
import { useState, useEffect } from "react";
import { MapPinCheck, Star, MapPinned, Flag } from "lucide-react";
import { httpJson } from "../../shared/api/http";
import "./activities.css";

const sections = [
  ["checkins", "Check-ins", MapPinCheck],
  ["reviews", "Reviews", Star],
  ["location_requests", "Location requests", MapPinned],
  ["location_reports", "Location reports", Flag],
] as const;
type Kind = (typeof sections)[number][0];
type Page = {
  total: number;
  items: {
    id: number;
    location: { name: string };
    created_at: string;
    status: string;
    text: string | null;
    rating: number | null;
  }[];
};
type History = Record<Kind, Page>;

export function Activities({ telegramInitData }: { telegramInitData: string | null }) {
  const [history, setHistory] = useState<History>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    httpJson<History>("/api/users/me/activity", { telegramInitData })
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [telegramInitData, retry]);
  return (
    <div className="activities">
      <h1>My activities</h1>
      <PublicationList kind="mine" telegramInitData={telegramInitData} />
      {error ? (
        <p role="alert">
          Couldn’t load your activities.{" "}
          <button
            onClick={() => {
              setError(false);
              setRetry(retry + 1);
            }}
          >
            Try again
          </button>
        </p>
      ) : !history ? (
        <p role="status">Loading your activities…</p>
      ) : (
        sections.map(([kind, label, Icon]) => (
          <section key={kind}>
            <h2>
              <Icon size={18} />
              {label}
              <small>{history[kind].total}</small>
            </h2>
            <ActivityList initial={history[kind]} kind={kind} telegramInitData={telegramInitData} />
          </section>
        ))
      )}
    </div>
  );
}

function ActivityList({
  initial,
  kind,
  telegramInitData,
}: {
  initial: Page;
  kind: Kind;
  telegramInitData: string | null;
}) {
  const [page, setPage] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function more() {
    setLoading(true);
    setError(false);
    try {
      const result = await httpJson<History>(
        "/api/users/me/activity?type=" + kind + "&offset=" + page.items.length,
        { telegramInitData },
      );
      const next = result[kind];
      setPage({ total: next.total, items: [...page.items, ...next.items] });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  if (!page.total) return <p>Nothing here yet</p>;
  return (
    <>
      <ul>
        {page.items.map((item) => (
          <li key={item.id}>
            <div>
              <strong>{item.location.name}</strong>
              <time dateTime={item.created_at}>
                {new Date(item.created_at).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
            </div>
            <span data-status={item.status}>{item.status}</span>
            {(item.text || item.rating != null) && (
              <p>
                {item.rating != null && item.rating + " / 3 ★  "}
                {item.text}
              </p>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert">Couldn’t load more entries.</p>}
      {page.items.length < page.total && (
        <button disabled={loading} onClick={more}>
          {loading ? "Loading…" : error ? "Try again" : "Show more"}
        </button>
      )}
      {page.items.length > initial.items.length && (
        <button
          disabled={loading}
          onClick={() => {
            setPage(initial);
            setError(false);
          }}
        >
          Show less
        </button>
      )}
    </>
  );
}
