import { useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, BookOpen, Newspaper, PenLine, X } from "lucide-react";
import { httpJson } from "../api/http";
import "./publications.css";

export type Publication = {
  id: string;
  kind: "articles" | "newsfeed";
  title: string;
  body: string;
  source_url: string | null;
  author: { nickname: string } | null;
  created_at: string;
  published_at: string | null;
  status: "published" | "pending" | "rejected";
};
type Draft = { title: string; body: string; source_url: string };
export function Composer({
  news = false,
  save,
}: {
  news?: boolean;
  save: (draft: Draft) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get("title")).trim(),
      body = String(data.get("body")).trim();
    if (!title || !body) {
      setError("Enter a title and some text.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await save({ title, body, source_url: String(data.get("source_url") || "").trim() });
      form.reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="publication-form" onSubmit={submit}>
      <h2>{news ? "New post" : "Write an article"}</h2>
      <p>
        {news
          ? "Published posts appear immediately on Home."
          : "Share your experience with the community. An admin will review your article before it appears under your nickname."}
      </p>
      <label>
        Title
        <input
          name="title"
          required
          maxLength={140}
          placeholder={news ? "What’s new?" : "Give your article a title"}
        />
      </label>
      <label>
        {news ? "Update" : "Article"}
        <textarea
          name="body"
          required
          maxLength={20000}
          rows={news ? 4 : 10}
          placeholder={news ? "Share an update…" : "Write your story…"}
        />
      </label>
      {news && (
        <label>
          Source link (optional)
          <input
            type="url"
            name="source_url"
            pattern="https://.+"
            placeholder="https://"
            maxLength={2048}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? "Saving…" : news ? "Publish post" : "Submit for review"}</button>
    </form>
  );
}

export function ArticleEditor({
  telegramInitData,
  onActivity,
}: {
  telegramInitData: string | null;
  onActivity: () => void;
}) {
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <div className="publication-form" role="status">
        <BookOpen />
        <h2>Article submitted</h2>
        <p>It’s pending review. You can check its status in My activities.</p>
        <button onClick={onActivity}>My activities</button>
      </div>
    );
  return (
    <Composer
      save={async ({ title, body }) => {
        await httpJson("/api/articles", { method: "POST", body: { title, body }, telegramInitData });
        setSent(true);
      }}
    />
  );
}

export function PublicationBody({ item }: { item: Publication }) {
  return (
    <div className="publication-body">
      <p>{item.body}</p>
      {item.source_url && (
        <a href={item.source_url} target="_blank" rel="noopener noreferrer">
          View original <ArrowUpRight size={15} />
        </a>
      )}
    </div>
  );
}

export function PublicationList({
  kind,
  telegramInitData,
  onWrite,
}: {
  kind: "articles" | "newsfeed" | "mine";
  telegramInitData?: string | null;
  onWrite?: () => void;
}) {
  const [items, setItems] = useState<Publication[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  function load(next: number) {
    setError(false);
    setLoading(true);
    if (next === page) setRetry(retry + 1);
    else setPage(next);
  }
  const [selected, setSelected] = useState<Publication | null>(null);
  const mine = kind === "mine",
    news = kind === "newsfeed";
  const Icon = news ? Newspaper : BookOpen;
  const title = news ? "Newsfeed" : mine ? "My articles" : "Articles";
  useEffect(() => {
    let active = true;
    const path = mine ? "users/me/articles" : kind;
    httpJson<{ items: Publication[]; total: number }>("/api/" + path + "?size=3&page=" + page, {
      telegramInitData,
    })
      .then((data) => {
        if (active) {
          setItems(data.items);
          setTotal(data.total);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kind, mine, page, retry, telegramInitData]);
  return (
    <section className="publications" aria-label={title}>
      <div className="pub-heading">
        <h2>
          <Icon size={19} />
          {title}
        </h2>
        {onWrite && (
          <button onClick={onWrite}>
            <PenLine size={15} />
            Write an article
          </button>
        )}
      </div>
      {loading ? (
        <p role="status">Loading…</p>
      ) : error ? (
        <button onClick={() => load(page)}>Couldn’t load posts. Try again</button>
      ) : items.length === 0 ? (
        <p>{mine ? "No submissions yet." : news ? "No updates yet." : "No articles published yet."}</p>
      ) : (
        <div className="pub-grid">
          {items.map((item) => (
            <button className="pub-card" key={item.id} onClick={() => setSelected(item)}>
              <small>
                {item.author?.nickname || "MoonLight"} ·{" "}
                {new Date(item.published_at || item.created_at).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </small>
              <strong>{item.title}</strong>
              <span>{item.body}</span>
              <b>
                {mine
                  ? item.status === "pending"
                    ? "Pending review"
                    : item.status === "rejected"
                      ? "Rejected"
                      : "Published"
                  : news
                    ? "Read update"
                    : Math.ceil(item.body.split(/\s+/).length / 200) + " min read"}{" "}
                <ArrowUpRight size={15} />
              </b>
            </button>
          ))}
        </div>
      )}
      {(page > 1 || total > 3) && (
        <div className="pub-pages">
          <button disabled={loading || page === 1} onClick={() => load(page - 1)}>
            Previous
          </button>
          {page} / {Math.max(page, Math.ceil(total / 3))}
          <button disabled={loading || page * 3 >= total} onClick={() => load(page + 1)}>
            Next
          </button>
        </div>
      )}
      {selected && (
        <dialog
          className="pub-reader"
          aria-label={selected.title}
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          onClose={() => setSelected(null)}
        >
          <button aria-label="Close reader" onClick={() => setSelected(null)}>
            <X size={20} />
          </button>
          <small>{selected.author?.nickname || "MoonLight"}</small>
          <h2>{selected.title}</h2>
          <PublicationBody item={selected} />
        </dialog>
      )}
    </section>
  );
}
