/**
 * Serie y número de tomo a partir del nombre del producto.
 *
 * Es una HEURÍSTICA y se equivoca. La regla al escribirla fue: **fallar en
 * detectar es seguro, detectar mal no lo es**. Si no está claro, devuelve null
 * y el artículo queda suelto, que es lo que había antes. Lo que no puede pasar
 * es colocar un tomo en la serie equivocada y que parezca que te falta.
 *
 * Por eso no se guarda en la base: se calcula sobre el nombre cada vez, y en
 * `product_series` solo vive lo que hayas corregido tú a mano. Así no hace
 * falta rellenar nada para lo que ya tienes, y si mañana mejora esto, mejora
 * para toda la colección sin tocar un dato.
 */
export interface SeriesGuess {
  series: string;
  volume: number;
}

export function guessSeries(name: string): SeriesGuess | null {
  let s = String(name ?? '');

  // El tomo entre paréntesis, antes de tirar los paréntesis: «アオのハコ(24)».
  s = s.replace(/[(（](\d{1,3})[)）]/g, ' $1 ');

  // Fuera lo que las tiendas cuelgan del título: 【中古】, [本/雑誌],
  // （ジャンプコミックス）, ≪少年コミック≫…
  s = s
    .replace(/【[^】]*】/g, ' ')
    .replace(/≪[^≫]*≫/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/（[^）]*）/g, ' ')
    .replace(/\([^)]*\)/g, ' ');

  // El autor va detrás de una barra en casi todas las tiendas japonesas.
  s = s.split(/[/／]/)[0];
  s = s.replace(/[\s\u3000]+/g, ' ').trim();

  const m = s.match(/^(.*?)[\s\u3000]*第?[\s\u3000]*(\d{1,3})[\s\u3000]*巻?$/);
  if (!m) return null;

  const series = m[1].trim();
  const volume = Number(m[2]);

  // «figma 1234» no es el tomo 234 de «figma 1».
  if (/\d$/.test(series)) return null;
  if (series.length < 2 || !Number.isFinite(volume) || volume < 1 || volume > 999) return null;

  return { series, volume };
}

/** Lo que manda es tu corrección; la heurística solo rellena el hueco. */
export function seriesOf(
  name: string,
  override: { series: string | null; volume: number | null }
): SeriesGuess | null {
  if (override.series) return { series: override.series, volume: override.volume ?? 0 };
  return guessSeries(name);
}
