import { useEffect, useState, type FormEvent } from "react";
import { Users, MapPin, Flag, LogOut, RefreshCw, Moon, ArrowLeft, LockKeyhole } from "lucide-react";
import { httpJson, HttpError } from "./shared/api/http";
import type { Location, LocationReview, AdminLocationReport } from "./entities/location/model/types";
import type { UserProfile } from "./entities/user/model/types";
import "./admin.css";

document.title = "MoonLight · Administration";
const baseUrl =
  import.meta.env.VITE_ADMIN_API_URL?.replace(/\/+$/, "") ||
  (import.meta.env.DEV ? "http://localhost:3000" : undefined);
const tabs = [
  ["members", "Members", Users],
  ["locations", "Locations", MapPin],
  ["reports", "Reports", Flag],
] as const;
type Tab = (typeof tabs)[number][0];
type Row = Location | LocationReview | AdminLocationReport | UserProfile;
const message = (e: unknown) => (e instanceof Error ? e.message : "Could not connect. Try again.");
const date = (value: string) => new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
function Brand() {
  return (
    <div className="brand">
      <Moon fill="currentColor" size={21} />
      MoonLight <small>Admin</small>
    </div>
  );
}

export function Admin() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      setToken("");
      setError("Your session expired. Sign in again.");
    }, 30 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [token]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result = await httpJson<{ token: string }>("/api/portal/login", {
        method: "POST",
        body,
        baseUrl,
      });
      setToken(result.token);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (token)
    return (
      <Dashboard
        token={token}
        logout={(expired = false) => {
          setToken("");
          setError(expired ? "Your session expired. Sign in again." : "");
        }}
      />
    );
  return (
    <main className="login">
      <form onSubmit={login}>
        <Brand />
        <h1>Sign in</h1>
        <p>Manage places, reviews and members.</p>
        <label>
          Username
          <input name="username" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          <LockKeyhole size={16} />
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

function Dashboard({ token, logout }: { token: string; logout: (expired?: boolean) => void }) {
  const [tab, setTab] = useState<Tab>("members");
  const [place, setPlace] = useState<Location | null>(null);
  const [pending, setPending] = useState(false);
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const path = "/api/portal/" + (place ? "locations/" + place.id + "/reviews" : tab);
  const url =
    path + "?offset=" + offset + (tab === "locations" && !place && pending ? "&pending=true" : "");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setRows([]);
    httpJson<Row[]>(url, { baseUrl, bearer: token })
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((e) => {
        if (active) {
          if (e instanceof HttpError && e.status === 401) logout(true);
          else setError(message(e));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [url, version, token, logout]);
  function navigate(next: Tab, location: Location | null = null, start = 0) {
    setTab(next);
    setPlace(location);
    setOffset(start);
    setFilter("");
    setNotice("");
    setError("");
    setVersion((v) => v + 1);
  }
  async function change(action: string, resource: string, method: "DELETE" | "PATCH", body?: object) {
    if (!window.confirm(action + "?")) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await httpJson("/api/portal/" + resource, { method, body, bearer: token, baseUrl });
      setNotice("Changes saved.");
      setVersion((v) => v + 1);
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) logout(true);
      else setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  function row(item: Row) {
    if ("nickname" in item) {
      const role = item.role === "admin" ? "user" : "admin";
      return (
        <>
          <div>
            <strong>{item.nickname}</strong>
            <small>
              Member #{item.id} · Joined {date(item.created_at)}
            </small>
          </div>
          <span>{item.role}</span>
          <button
            onClick={() =>
              change(
                "Change " + item.nickname + " to " + role,
                "members/" + item.id + "/role",
                "PATCH",
                { role },
              )
            }
          >
            {role === "admin" ? "Make admin" : "Remove admin"}
          </button>
        </>
      );
    }
    if ("location_name" in item)
      return (
        <div>
          <strong>{item.location_name}</strong>
          <small>
            Location #{item.location_id} · {date(item.created_at)}
          </small>
          <p>{item.reasons.join(", ").replaceAll("_", " ")}</p>
          {item.text && <p>{item.text}</p>}
        </div>
      );
    if ("name" in item)
      return (
        <>
          <div>
            <strong>{item.name}</strong>
            <small>
              #{item.id} · {item.address || [item.latitude, item.longitude].join(", ")}
            </small>
            <p>{item.description}</p>
          </div>
          {item.is_approved ? (
            <span>Approved</span>
          ) : (
            <button
              className="primary"
              onClick={() =>
                change("Approve " + item.name, "locations/" + item.id + "/approve", "PATCH")
              }
            >
              Approve
            </button>
          )}
          <button onClick={() => navigate("locations", item)}>Reviews</button>
          <button
            className="danger"
            onClick={() =>
              change(
                "Permanently delete " + item.name + " and its reviews, reports and check-ins",
                "locations/" + item.id,
                "DELETE",
              )
            }
          >
            Delete
          </button>
        </>
      );
    return (
      <>
        <div>
          <strong>{item.user_nickname || item.source}</strong>
          <small>
            {date(item.created_at)} · {item.rating == null ? "Unrated" : item.rating + " / 3 stars"} ·{" "}
            {item.payment_status || "Payment unspecified"}
          </small>
          <p>{item.text}</p>
        </div>
        <button
          className="danger"
          onClick={() => change("Permanently delete review #" + item.id, "reviews/" + item.id, "DELETE")}
        >
          Delete review
        </button>
      </>
    );
  }
  const visible = rows.filter((item) =>
    Object.values(item).join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <>
      <header>
        <Brand />
        <button onClick={() => logout()}>
          <LogOut size={16} />
          Sign out
        </button>
      </header>
      <main className="portal">
        <nav>
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-current={tab === id ? "page" : undefined}
              disabled={saving}
              onClick={() => navigate(id)}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </nav>
        {place && (
          <button onClick={() => navigate("locations")}>
            <ArrowLeft size={16} />
            Locations
          </button>
        )}
        <h1>{place ? "Reviews · " + place.name : tabs.find(([id]) => id === tab)?.[1]}</h1>
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search this page"
            aria-label="Search this page"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {tab === "locations" && !place && (
            <label>
              <input
                type="checkbox"
                checked={pending}
                disabled={saving}
                onChange={(e) => {
                  setPending(e.target.checked);
                  navigate(tab);
                }}
              />
              Pending only
            </label>
          )}
          <button
            aria-label="Refresh"
            disabled={loading || saving}
            onClick={() => {
              setNotice("");
              setVersion((v) => v + 1);
            }}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <fieldset disabled={saving || loading} aria-label="Results">
          {loading ? (
            <p role="status">Loading…</p>
          ) : visible.length ? (
            visible.map((item) => <article key={item.id}>{row(item)}</article>)
          ) : (
            !error && <p>No results on this page.</p>
          )}
        </fieldset>
        <footer>
          <button
            disabled={!offset || saving || loading}
            onClick={() => navigate(tab, place, offset - 50)}
          >
            Previous
          </button>
          Page {offset / 50 + 1}
          <button
            disabled={rows.length < 50 || saving || loading}
            onClick={() => navigate(tab, place, offset + 50)}
          >
            Next
          </button>
        </footer>
      </main>
    </>
  );
}
