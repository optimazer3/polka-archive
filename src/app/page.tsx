"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

type Card = {
  id: string; title: string; original: string; category: string; created_at: string;
  description: string; tags: string[]; shelf_ids: string[]; cover_type: string | null; image_type: string | null;
  image_name: string | null; status: "pending" | "processing" | "ready" | "failed";
  processing_error: string | null; search_note: string | null;
};
type Shelf = { id: string; name: string; count: number };
const posterCategories = ["Кино", "Сериалы", "Книги", "Игры"];
function cardStyle(category: string) {
  if (posterCategories.includes(category)) return "poster";
  if (category === "Музыка") return "album";
  if (["Искусство", "Дизайн", "Архитектура", "Места"].includes(category)) return "visual";
  return "editorial";
}
type Settings = { configured: boolean; search: boolean; model: string };
const requestHeaders = { "x-shelf-request": "1" };
const isLink = (value: string) => /^https?:\/\/[^\s]+$/i.test(value);
const statuses = { pending: "В очереди", processing: "Обработка…", ready: "Готово", failed: "Ошибка обработки" };

export default function Home() {
  const [cards, setCards] = useState<Card[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [activeShelf, setActiveShelf] = useState<string | null>(null);
  const [shelfDialog, setShelfDialog] = useState<"new" | "edit" | null>(null);
  const [shelfName, setShelfName] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Все");
  const [input, setInput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [adding, setAdding] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [search, setSearch] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const activeCard = cards.find(card => card.id === selected);
  const currentShelf = shelves.find(shelf => shelf.id === activeShelf);

  useEffect(() => {
    let alive = true;
    async function refresh() {
      try {
        const [response, shelfResponse] = await Promise.all([fetch("/api/cards", { cache: "no-store" }), fetch("/api/shelves", { cache: "no-store" })]);
        if (shelfResponse.ok && alive) setShelves(await shelfResponse.json());
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (alive) setCards(result);
      } catch {
        if (alive) setError("Не удалось загрузить архив. Обнови страницу.");
      } finally { if (alive) setLoaded(true); }
    }
    void refresh();
    const timer = setInterval(refresh, 4000);
    fetch("/api/settings", { cache: "no-store" }).then(async response => {
      if (response.ok && alive) {
        const data = await response.json();
        setSettings(data);
        setSearch(data.search);
      }
    }).catch(() => {});
    return () => { alive = false; clearInterval(timer); };
  }, []);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function chooseFile(next?: File) {
    if (!next) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type) || next.size > 10 * 1024 * 1024) {
      setError("Выбери JPG, PNG или WebP размером до 10 МБ.");
      return;
    }
    setError("");
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  function openAdd() { setError(""); setAdding(true); }
  function openSettings() { setError(""); setSearch(settings?.search ?? true); setConfiguring(true); }
  function closeAdd() { if (!busy) { setAdding(false); setError(""); } }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim() && !file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("original", input.trim());
      if (activeShelf) form.append("shelfId", activeShelf);
      if (file) form.append("image", file);
      const response = await fetch("/api/cards", { method: "POST", headers: requestHeaders, body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить находку.");
      setCards(items => [data, ...items.filter(item => item.id !== data.id)]);
      setInput(""); setFile(null); setPreview(""); setAdding(false);
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось сохранить находку."); }
    finally { setBusy(false); }
  }

  async function saveConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/settings", { method: "POST", headers: { ...requestHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ key, search }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSettings(data); setKey(""); setConfiguring(false);
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось сохранить настройки."); }
    finally { setBusy(false); }
  }

  async function cardAction(card: Card, method: "DELETE" | "POST") {
    if (method === "DELETE" && !window.confirm("Удалить эту находку из архива?")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/cards/" + card.id, { method, headers: requestHeaders });
      if (!response.ok) throw new Error();
      if (method === "DELETE") { setCards(items => items.filter(item => item.id !== card.id)); setSelected(null); }
      else setCards(items => items.map(item => item.id === card.id ? { ...item, status: "pending", processing_error: null } : item));
    } catch { setError("Не удалось выполнить действие."); }
    finally { setBusy(false); }
  }

  async function saveShelf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const editing = shelfDialog === "edit" && currentShelf;
      const response = await fetch("/api/shelves" + (editing ? "/" + currentShelf.id : ""), {
        method: editing ? "PATCH" : "POST", headers: { ...requestHeaders, "Content-Type":"application/json" }, body: JSON.stringify({name:shelfName}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить полку.");
      setShelves(items => editing ? items.map(item => item.id === data.id ? {...item,name:data.name} : item) : [...items,data]);
      setActiveShelf(data.id); setCategory("Все"); setShelfDialog(null); setShelfName("");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось сохранить полку."); }
    finally { setBusy(false); }
  }
  async function deleteShelf() {
    if (!currentShelf || !window.confirm("Удалить полку? Карточки останутся в архиве.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/shelves/" + currentShelf.id, {method:"DELETE", headers:requestHeaders});
      if (!response.ok) throw new Error();
      setCards(items => items.map(card => ({...card,shelf_ids:card.shelf_ids.filter(id => id !== currentShelf.id)})));
      setShelves(items => items.filter(item => item.id !== currentShelf.id)); setActiveShelf(null); setShelfDialog(null);
    } catch { setError("Не удалось удалить полку."); }
    finally { setBusy(false); }
  }
  async function toggleShelf(card: Card, shelfId: string) {
    setBusy(true); setError("");
    const shelfIds = card.shelf_ids.includes(shelfId) ? card.shelf_ids.filter(id => id !== shelfId) : [...card.shelf_ids, shelfId];
    try {
      const response = await fetch("/api/cards/" + card.id, {method:"PUT",headers:{...requestHeaders,"Content-Type":"application/json"},body:JSON.stringify({shelf_ids:shelfIds})});
      if (!response.ok) throw new Error();
      const data = await response.json();
      setCards(items => items.map(item => item.id === card.id ? {...item,shelf_ids:data.shelf_ids} : item));
    } catch { setError("Не удалось изменить полки карточки."); }
    finally { setBusy(false); }
  }
  const shelfCards = activeShelf ? cards.filter(card => card.shelf_ids.includes(activeShelf)) : cards;
  const categories = ["Все", ...new Set(shelfCards.map(card => card.category))];
  const visible = shelfCards.filter(card => (category === "Все" || category === card.category) && [card.title, card.original, card.description, card.category, ...card.tags].join(" ").toLowerCase().includes(query.toLowerCase()));
  const pending = shelfCards.filter(card => card.status === "pending" || card.status === "processing").length;

  return <div className="shell">
    <aside className="sidebar">
      <Link className="wordmark" href="/">Shelf<span>.</span></Link>
      <div className="sidebar-label">ЛИЧНАЯ КОЛЛЕКЦИЯ</div>
      <nav className="shelf-nav">
        <button className={"nav-item " + (!activeShelf ? "active" : "")} onClick={() => { setActiveShelf(null); setCategory("Все"); setQuery(""); }}>▤ <span>Архив</span><small>{cards.length}</small></button>
        <div className="shelf-nav-heading"><span>ПОЛКИ</span><button aria-label="Создать полку" onClick={() => { setError(""); setShelfName(""); setShelfDialog("new"); }}>+</button></div>
        {shelves.map(shelf => <button key={shelf.id} className={"nav-item shelf-nav-item " + (activeShelf === shelf.id ? "active" : "")} onClick={() => {setActiveShelf(shelf.id);setCategory("Все");setQuery("");}}><span>{shelf.name}</span><small>{cards.filter(card => card.shelf_ids.includes(shelf.id)).length}</small></button>)}
      </nav>
      <div className="side-bottom"><button className="nav-item" onClick={openSettings}>⚙ <span>Настройки ИИ</span><i className={settings?.configured ? "connected" : "disconnected"} /></button><div className="sidebar-footer">Кабинет коллекционера</div></div>
    </aside>
    <main>
      <header className="topbar"><label className="search"><span aria-hidden="true">⌕</span><input aria-label="Поиск по архиву" placeholder="Поиск по архиву" value={query} onChange={event => setQuery(event.target.value)} /></label><button onClick={openAdd}>＋ Добавить</button></header>
      <section className="collection">
        <div className="heading"><div className="heading-title"><h1>{currentShelf?.name || "Архив"}</h1>{currentShelf && <button className="shelf-edit" onClick={() => {setError("");setShelfName(currentShelf.name);setShelfDialog("edit");}}>Редактировать</button>}</div><p>{shelfCards.length} объектов{pending > 0 && " · " + pending + " в обработке"}</p></div>
        {settings && !settings.configured && <div className="setup-notice"><span>Подключи Polza AI для автоматического оформления находок.</span><button className="outline" onClick={openSettings}>Подключить ИИ</button></div>}
        {categories.length > 1 && <div className="filters">{categories.map(item => <button key={item} className={item === category ? "filter selected" : "filter"} onClick={() => setCategory(item)}>{item}</button>)}</div>}
        {error && !adding && !configuring && !activeCard && !shelfDialog && <p role="alert" className="error">{error}</p>}
        {!loaded ? <p className="empty-note">Загрузка коллекции…</p> : visible.length === 0 ? <div className="empty">
          <div className="empty-art" aria-hidden="true"><i/><i/><i/></div>
          <h2>{query ? "Ничего не найдено" : "Начало коллекции"}</h2>
          <p>{query ? "Попробуй изменить запрос." : "Сохрани ссылку, фотографию, название или мысль, к которой захочется вернуться."}</p>
          {!query && <button className="outline" onClick={openAdd}>Добавить объект</button>}
        </div> : <div className="cards">{visible.map(card => <article key={card.id} className={"card " + cardStyle(card.category)}>
          {(card.image_type || card.cover_type) && <button className="card-image" onClick={() => { setError(""); setSelected(card.id); }}><Image src={"/api/cards/" + card.id + "/image"} alt={card.image_name || card.title} fill unoptimized sizes="(max-width: 720px) 100vw, 320px" /></button>}
          <div className="card-body">
            <div className="card-meta"><span>{card.category}</span><time>{new Date(card.created_at).toLocaleDateString("ru-RU")}</time></div>
            <button className="card-title" onClick={() => { setError(""); setSelected(card.id); }}>{card.title}</button>
            {card.description ? <p className="excerpt">{card.description}</p> : card.original && <p className="excerpt">{card.original}</p>}
            {card.tags.length > 0 && <div className="tags">{card.tags.slice(0, 3).map(tag => <span key={tag}>{tag}</span>)}</div>}
            {card.status !== "ready" && <div className={"status " + card.status}>{statuses[card.status]}</div>}
          </div>
        </article>)}</div>}
      </section>
    </main>
    {shelfDialog && <div className="overlay" onClick={() => !busy && setShelfDialog(null)}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="shelf-title" onClick={event => event.stopPropagation()}>
      <div className="dialog-heading"><h2 id="shelf-title">{shelfDialog === "new" ? "Новая полка" : "Настройки полки"}</h2><button className="close" aria-label="Закрыть" onClick={() => setShelfDialog(null)} disabled={busy}>×</button></div>
      <form onSubmit={saveShelf}><label htmlFor="shelf-name">Название</label><input id="shelf-name" className="field" autoFocus maxLength={80} required value={shelfName} onChange={event => setShelfName(event.target.value)} placeholder="Например, Кинематограф" />{error && <p role="alert" className="error">{error}</p>}<button className="shelf-save" disabled={busy || !shelfName.trim()}>{busy ? "Сохраняем…" : "Сохранить полку"}</button></form>
      {shelfDialog === "edit" && <button className="delete" onClick={deleteShelf} disabled={busy}>Удалить полку</button>}
    </section></div>}
    {adding && <div className="overlay" onClick={closeAdd}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()} onPaste={event => { const image = [...event.clipboardData.files].find(item => item.type.startsWith("image/")); if (image) { event.preventDefault(); chooseFile(image); } }}>
      <div className="dialog-heading"><h2 id="dialog-title">Новая находка</h2><button className="close" aria-label="Закрыть" onClick={closeAdd} disabled={busy}>×</button></div>
      <form onSubmit={save}>
        <label htmlFor="source">Ссылка, название или текст</label><textarea id="source" autoFocus maxLength={20000} value={input} onChange={event => setInput(event.target.value)} placeholder="Что хочешь сохранить?" />
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => chooseFile(event.target.files?.[0])}/>
        <div className="dropzone" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }}>
          {file && preview ? <div className="preview"><Image src={preview} alt="Загруженное изображение" width={80} height={80} unoptimized /><span>{file.name}</span><button type="button" className="close" aria-label="Убрать изображение" onClick={() => { setFile(null); setPreview(""); if (fileInput.current) fileInput.current.value = ""; }}>×</button></div> : <button type="button" className="upload-button" onClick={() => fileInput.current?.click()}>＋ Загрузить или перетащить фото <small>Также можно вставить скриншот из буфера обмена</small></button>}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy || (!input.trim() && !file)}>{busy ? "Сохраняем…" : "Сохранить в архив"}</button>
      </form>
    </section></div>}
    {configuring && <div className="overlay" onClick={() => !busy && setConfiguring(false)}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={event => event.stopPropagation()}>
      <div className="dialog-heading"><h2 id="settings-title">Настройки ИИ</h2><button className="close" aria-label="Закрыть" onClick={() => setConfiguring(false)} disabled={busy}>×</button></div>
      <p className="muted">Модель {settings?.model || "qwen/qwen4-35b-a3b"} · {settings?.configured ? "Подключена" : "Ожидает подключения"}</p>
      <form onSubmit={saveConfiguration}>
        <label htmlFor="api-key">API-ключ Polza AI</label><input id="api-key" className="field" type="password" autoComplete="off" placeholder={settings?.configured ? "Ключ сохранён — введите новый для замены" : "Вставьте API-ключ"} value={key} onChange={event => setKey(event.target.value)} required={!settings?.configured}/>
        <label className="checkbox"><input type="checkbox" checked={search} onChange={event => setSearch(event.target.checked)} /> Искать публичные сведения в интернете</label>
        <p className="muted small">Поиск использует Perplexity Sonar через Polza AI и оплачивается отдельно от Qwen. Ключ хранится на твоём сервере.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy || (!key.trim() && !settings?.configured)}>{busy ? "Проверяем подключение…" : "Сохранить настройки"}</button>
      </form>
    </section></div>}
    {activeCard && <div className="overlay" onClick={() => setSelected(null)}><section className="dialog detail" role="dialog" aria-modal="true" aria-labelledby="detail-title" onClick={event => event.stopPropagation()}>
      <div className="dialog-heading"><div><p className="card-meta">{activeCard.category}</p><h2 id="detail-title">{activeCard.title}</h2></div><button className="close" aria-label="Закрыть" onClick={() => setSelected(null)}>×</button></div>
      {(activeCard.image_type || activeCard.cover_type) && <a className="detail-image" href={"/api/cards/" + activeCard.id + "/image"} target="_blank" rel="noreferrer"><Image src={"/api/cards/" + activeCard.id + "/image"} alt={activeCard.image_name || activeCard.title} fill unoptimized sizes="600px" /></a>}
      {activeCard.description && <p className="detail-description">{activeCard.description}</p>}
      <div className="tags">{activeCard.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
      <div className="detail-section"><h3>Полки</h3><div className="shelf-choices">{shelves.length ? shelves.map(shelf => <button key={shelf.id} className={"filter " + (activeCard.shelf_ids.includes(shelf.id) ? "selected" : "")} disabled={busy} onClick={() => toggleShelf(activeCard,shelf.id)}>{activeCard.shelf_ids.includes(shelf.id) ? "✓ " : "+ "}{shelf.name}</button>) : <button className="outline" onClick={() => {setSelected(null);setShelfName("");setShelfDialog("new");}}>Создать полку</button>}</div></div>
      {activeCard.original && <div className="detail-section"><h3>Оригинал</h3>{isLink(activeCard.original) ? <a href={activeCard.original} target="_blank" rel="noreferrer">{activeCard.original} ↗</a> : <p>{activeCard.original}</p>}</div>}
      {activeCard.search_note && <p className="muted small">{activeCard.search_note}</p>}
      {activeCard.status !== "ready" && <p className={"status " + activeCard.status}>{statuses[activeCard.status]}{activeCard.processing_error && " · " + activeCard.processing_error}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="detail-actions">{(activeCard.status === "failed" || activeCard.status === "ready") && <button className="outline" disabled={busy} onClick={() => cardAction(activeCard, "POST")}>Обработать повторно</button>}<button className="delete" disabled={busy} onClick={() => cardAction(activeCard, "DELETE")}>Удалить</button></div>
    </section></div>}
  </div>;
}
