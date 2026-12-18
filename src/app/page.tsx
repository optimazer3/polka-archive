"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
type Card = { id: string; title: string; original: string; category: string; created_at: string };
export default function Home() {
  const [cards, setCards] = useState<Card[]>([]);
  const [query, setQuery] = useState("");
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    fetch("/api/cards").then(async (response) => {
      if (!response.ok) throw new Error();
      setCards(await response.json());
    }).catch(() => setError("Не удалось загрузить архив. Обнови страницу.")).finally(() => setLoaded(true));
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ original: input.trim() }) });
      if (!response.ok) throw new Error();
      const card: Card = await response.json();
      setCards((items) => [card, ...items]);
      setInput("");
      setAdding(false);
    } catch { setError("Не удалось сохранить находку. Попробуй ещё раз."); }
    finally { setBusy(false); }
  }
  const visible = cards.filter((card) => [card.title, card.original, card.category].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <div className="shell">
    <aside className="sidebar">
      <Link className="wordmark" href="/">Shelf<span>.</span></Link>
      <div className="sidebar-label">ЛИЧНАЯ КОЛЛЕКЦИЯ</div>
      <nav><Link className="active" href="/">▤ <span>Архив</span><small>{cards.length}</small></Link></nav>
      <div className="sidebar-footer">Кабинет коллекционера</div>
    </aside>
    <main>
      <header className="topbar"><label className="search"><span aria-hidden="true">⌕</span><input aria-label="Поиск по архиву" placeholder="Поиск по архиву" value={query} onChange={(event) => setQuery(event.target.value)} /></label><button onClick={() => setAdding(true)}>＋ Добавить</button></header>
      <section className="collection">
        <div className="heading"><h1>Архив</h1><p>Объекты · {cards.length}</p></div>
        {error && <p role="alert" className="error">{error}</p>}
        {!loaded ? <p className="empty-note">Загрузка коллекции…</p> : visible.length === 0 ? <div className="empty">
          <div className="empty-art" aria-hidden="true"><i/><i/><i/></div>
          <h2>{query ? "Ничего не найдено" : "Начало коллекции"}</h2>
          <p>{query ? "Попробуй изменить запрос." : "Сохрани ссылку, название или мысль, к которой захочется вернуться."}</p>
          {!query && <button className="outline" onClick={() => setAdding(true)}>Добавить первый объект</button>}
        </div> : <div className="cards">{visible.map((card) => <article key={card.id} className="card">
          <div className="card-meta"><span>{card.category}</span><time>{new Date(card.created_at).toLocaleDateString("ru-RU")}</time></div>
          <h2>{card.title}</h2>
          {/^https?:\/\/[^\s]+$/i.test(card.original) ? <a href={card.original} target="_blank" rel="noreferrer">Источник ↗</a> : <p className="original">{card.original}</p>}
        </article>)}</div>}
      </section>
    </main>
    {adding && <div className="overlay" onClick={() => !busy && setAdding(false)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-heading"><h2 id="dialog-title">Новая находка</h2><button className="close" aria-label="Закрыть" onClick={() => setAdding(false)} disabled={busy}>×</button></div>
        <form onSubmit={save}><label htmlFor="source">Ссылка, название или текст</label><textarea id="source" autoFocus required maxLength={20000} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Что хочешь сохранить?" />{error && <p role="alert" className="error">{error}</p>}<button disabled={busy || !input.trim()}>{busy ? "Сохраняем…" : "Сохранить в архив"}</button></form>
      </section>
    </div>}
  </div>;
}