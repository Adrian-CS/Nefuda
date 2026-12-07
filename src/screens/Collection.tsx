import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { api, type CollectionItem, type Vocab, type VocabRow } from '../lib/api';
import { useI18n, yen, type Lang } from '../i18n';
import { IconScan, IconSettings } from '../icons';
import { seriesOf } from '../lib/series';

/** Lista, cuadrícula o series. Se recuerda: cada quien mira la suya de un modo. */
type View = 'list' | 'grid' | 'series';
const VIEW_KEY = 'nefuda.view';

/** Nombre de una fila de vocabulario en el idioma activo. */
/**
 * Solo necesita los tres nombres, así que los pide y ya: exigir `VocabRow`
 * entero dejaba fuera a `PriceByCondition`, que trae los nombres del grado
 * pero no el `id` de la fila de vocabulario.
 */
export const label = (row: Pick<VocabRow, 'name_es' | 'name_en' | 'name_ja'>, lang: Lang) =>
  lang === 'ja' ? row.name_ja : lang === 'en' ? row.name_en : row.name_es;

export default function Collection() {
  const { t, lang } = useI18n();
  const [items, setItems] = useState<CollectionItem[] | null>(null);
  const [vocab, setVocab] = useState<Vocab | null>(null);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [statusId, setStatusId] = useState<number | null>(null);
  const [view, setView] = useState<View>(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    return saved === 'grid' || saved === 'series' ? saved : 'list';
  });

  useEffect(() => {
    localStorage.setItem(VIEW_KEY, view);
  }, [view]);

  useEffect(() => {
    Promise.all([api.collection(), api.vocab()])
      .then(([i, v]) => {
        setItems(i);
        setVocab(v);
      })
      .catch(() => setItems([]));
  }, []);

  const inCollection = useMemo(
    () => new Set(vocab?.statuses.filter((s) => s.in_collection).map((s) => s.id) ?? []),
    [vocab]
  );

  const totals = useMemo(() => {
    const mine = (items ?? []).filter((i) => inCollection.has(i.status_id));
    return {
      pieces: mine.length,
      spent: mine.reduce((sum, i) => sum + (i.paid_price ?? 0), 0),
      // Primero lo que pagaste, que es el dato que de verdad conoces; el precio
      // de tienda solo cuando no lo apuntaste. Al revés, un ejemplar comprado
      // de oferta figuraría a precio de escaparate y el total sería ficción.
      worth: mine.reduce((sum, i) => sum + (i.paid_price ?? i.best_price ?? 0), 0),
    };
  }, [items, inCollection]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter((i) => {
      if (categoryId !== null && i.category_id !== categoryId) return false;
      if (statusId !== null && i.status_id !== statusId) return false;
      if (!q) return true;
      return i.name.toLowerCase().includes(q) || (i.jan ?? '').includes(q);
    });
  }, [items, query, categoryId, statusId]);

  /**
   * Agrupado por serie, con los huecos.
   *
   * Los huecos se buscan ENTRE el tomo más bajo y el más alto que tienes, no
   * desde el 1: la app sabe lo que tienes, no cuántos tomos publicaron. Si solo
   * tienes el 24, decir que te faltan 23 sería inventarse la longitud de la
   * serie. Con el 13 y el 15, el 14 sí es un hueco de verdad.
   */
  const grouped = useMemo(() => {
    const groups = new Map<string, Map<number, CollectionItem>>();
    const loose: CollectionItem[] = [];

    for (const item of visible) {
      const guess = seriesOf(item.name, item);
      if (!guess || !guess.volume) {
        loose.push(item);
        continue;
      }
      const vols = groups.get(guess.series) ?? new Map<number, CollectionItem>();
      vols.set(guess.volume, item);
      groups.set(guess.series, vols);
    }

    const series = [...groups.entries()]
      .map(([name, vols]) => {
        const nums = [...vols.keys()].sort((a, b) => a - b);
        const run: { n: number; item: CollectionItem | null }[] = [];
        for (let n = nums[0]; n <= nums[nums.length - 1]; n++) {
          run.push({ n, item: vols.get(n) ?? null });
        }
        return { name, run, have: nums.length, gaps: run.filter((v) => !v.item).map((v) => v.n) };
      })
      .sort((a, b) => a.name.localeCompare(b.name, lang === 'ja' ? 'ja' : undefined));

    return { series, loose };
  }, [visible, lang]);

  if (items === null) return <div className="screen" aria-busy="true" />;

  return (
    <div className="screen">
      <header className="header">
        <div>
          <h1 className="brand">Nefuda</h1>
          <p className="brand-sub">値札 · {t.subtitle}</p>
        </div>
        <nav className="header-actions">
          <Link href="/ajustes" className="icon-button" aria-label={t.settings}>
            <IconSettings />
          </Link>
        </nav>
      </header>

      <div className="stats">
        <div className="stat">
          <span className="stat-label">{t.pieces}</span>
          <strong className="stat-value">{totals.pieces}</strong>
        </div>
        <div className="stat">
          <span className="stat-label">{t.spent}</span>
          <strong className="stat-value">{yen(totals.spent, lang)}</strong>
        </div>
        <div className="stat">
          <span className="stat-label">{t.worth}</span>
          <strong className="stat-value stat-value--up">{yen(totals.worth, lang)}</strong>
        </div>
      </div>

      <label className="search">
        <span className="visually-hidden">{t.searchPlaceholder}</span>
        <input
          type="search"
          inputMode="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.searchPlaceholder}
        />
      </label>

      {/* Las categorías salen de la base de datos, así que los chips incluyen
          las que se haya creado el usuario sin tocar este componente. */}
      <div className="chips">
        <button
          type="button"
          className={categoryId === null ? 'chip chip--on' : 'chip'}
          onClick={() => setCategoryId(null)}
        >
          {t.all}
        </button>
        {vocab?.categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={categoryId === c.id ? 'chip chip--on' : 'chip'}
            onClick={() => setCategoryId(c.id)}
          >
            {label(c, lang)}
          </button>
        ))}
      </div>

      {/* Estados: 'deseado' y 'pedido' son justo el «qué NO tengo», y hasta
          ahora no había forma de verlos solos. */}
      <div className="chips">
        <button
          type="button"
          className={statusId === null ? 'chip chip--on' : 'chip'}
          onClick={() => setStatusId(null)}
        >
          {t.all}
        </button>
        {vocab?.statuses.map((s) => (
          <button
            key={s.id}
            type="button"
            className={statusId === s.id ? 'chip chip--on' : 'chip'}
            onClick={() => setStatusId(s.id)}
          >
            {label(s, lang)}
          </button>
        ))}
      </div>

      <div className="viewbar" role="group" aria-label={t.view}>
        {([
          ['list', t.viewList],
          ['grid', t.viewGrid],
          ['series', t.viewSeries],
        ] as const).map(([id, name]) => (
          <button
            key={id}
            type="button"
            className={view === id ? 'viewbar-btn viewbar-btn--on' : 'viewbar-btn'}
            aria-pressed={view === id}
            onClick={() => setView(id)}
          >
            {name}
          </button>
        ))}
      </div>

      {/* Cuadrícula: la foto manda y el texto estorba. Es lo que hacía bien la
          galería del móvil y lo único que esta app no tenía. */}
      {view === 'grid' && (
        <ul className="grid">
          {visible.map((item) => (
            <li key={item.id}>
              <Link href={`/item/${item.id}`} className="card">
                {item.photo_key ? (
                  <img
                    className="card-img"
                    src={`/api/photo/${encodeURIComponent(item.photo_key)}`}
                    alt=""
                    loading="lazy"
                  />
                ) : item.image_url ? (
                  <img className="card-img" src={item.image_url} alt="" loading="lazy" />
                ) : (
                  <div className="card-img card-img--empty" />
                )}
                <span className="card-name">{item.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {view === 'series' && (
        <div className="series">
          {grouped.series.map((s) => (
            <section className="serie" key={s.name}>
              {/* El nombre sale del título de la tienda y no se traduce. */}
              <h2 className="serie-name">{s.name}</h2>
              <p className="serie-meta">
                {s.have} ·{' '}
                {s.gaps.length > 0 ? `${t.gaps}: ${s.gaps.join(', ')}` : t.noGaps}
              </p>
              <div className="serie-vols">
                {s.run.map(({ n, item }) =>
                  item ? (
                    <Link key={n} href={`/item/${item.id}`} className="vol">
                      {n}
                    </Link>
                  ) : (
                    <span key={n} className="vol vol--gap" title={t.gaps}>
                      {n}
                    </span>
                  )
                )}
              </div>
            </section>
          ))}

          {/* Lo que no es una serie numerada: figuras, discos, sueltos. */}
          {grouped.loose.length > 0 && (
            <section className="serie">
              <h2 className="serie-name">{t.looseItems}</h2>
              <ul className="items">
                {grouped.loose.map((item) => (
                  <li key={item.id}>
                    <Link href={`/item/${item.id}`} className="item">
              {/* La tuya primero: reconoces antes tu estantería que la foto de
                          catálogo de la tienda, que es justo el problema de la galería. */}
                      {item.photo_key ? (
                        <img
                          className="item-thumb"
                          src={`/api/photo/${encodeURIComponent(item.photo_key)}`}
                          alt=""
                          loading="lazy"
                        />
                      ) : item.image_url ? (
                        <img className="item-thumb" src={item.image_url} alt="" loading="lazy" />
                      ) : (
                        <div className="item-thumb item-thumb--empty" />
                      )}
                      <div className="item-body">
                        <span className="item-name">{item.name}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {view === 'list' && (
      <ul className="items">
        {visible.map((item) => (
          <li key={item.id}>
            <Link href={`/item/${item.id}`} className="item">
              {/* La tuya primero: reconoces antes tu estantería que la foto de
                  catálogo de la tienda, que es justo el problema de la galería. */}
              {item.photo_key ? (
                <img
                  className="item-thumb"
                  src={`/api/photo/${encodeURIComponent(item.photo_key)}`}
                  alt=""
                  loading="lazy"
                />
              ) : item.image_url ? (
                <img className="item-thumb" src={item.image_url} alt="" loading="lazy" />
              ) : (
                <div className="item-thumb item-thumb--empty" />
              )}
              <div className="item-body">
                <span className="item-name">{item.name}</span>
                <span className="item-meta">
                  {item.paid_price !== null ? `${t.paid} ${yen(item.paid_price, lang)}` : null}
                  {item.target_price !== null ? ` · ${t.target} ${yen(item.target_price, lang)}` : null}
                </span>
              </div>
              {item.best_price !== null && (
                <span className="item-price">{yen(item.best_price, lang)}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      )}

      <nav className="tabbar">
        <Link href="/" className="tab tab--on">{t.navCollection}</Link>
        <Link href="/escanear" className="tab tab--scan" aria-label={t.scan}>
          <IconScan />
        </Link>
        <Link href="/alertas" className="tab">{t.navAlerts}</Link>
      </nav>
    </div>
  );
}
