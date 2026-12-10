import { getDict, getLang } from '@/lib/i18n-server';
import TourClient, { type TourSlide } from './TourClient';
import styles from './Tour.module.css';

/** Zrzut z aplikacji w języku strony (public/home/<lang>/), 16:10. */
function Shot({ lang, file, alt, width, height }: { lang: string; file: string; alt: string; width: number; height: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/home/${lang}/${file}`} alt={alt} width={width} height={height} loading="lazy" decoding="async" className={styles.shot} />
  );
}

/**
 * "Jak to działa" jako jedno okno: 4 funkcje (rysowanie, eksport, claim łóżka, sterowanie), obraz i opis zmieniają się
 * w miejscu zamiast długiego przewijania. Treść i obrazy składa serwer, przełączanie robi TourClient.
 */
export default async function Tour() {
  const [{ home }, lang] = await Promise.all([getDict(), getLang()]);
  const [draw, share] = home.how.steps;
  const r = home.rules;

  const slides: TourSlide[] = [
    { id: 'draw', title: draw.title, text: draw.text, media: <Shot lang={lang} file="plan.webp" alt={draw.alt} width={1280} height={800} /> },
    { id: 'share', title: share.title, text: share.text, media: <Shot lang={lang} file="export.webp" alt={share.alt} width={960} height={600} /> },
    { id: 'bed', title: r.bed.title, text: r.bed.text, media: <Shot lang={lang} file="bed.webp" alt={r.bed.alt} width={970} height={606} /> },
    {
      id: 'controls',
      title: r.controls.title,
      text: r.controls.text,
      media: (
        <div className={styles.keys} aria-hidden>
          <div className={styles.keyGroup}>
            <div className={styles.keyRow}>
              {['V', 'S', 'B', 'X'].map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </div>
            <span>{r.controls.tools}</span>
          </div>
          <div className={styles.keyLine}>
            <div className={styles.keyGroup}>
              <kbd>R</kbd>
              <span>{r.controls.rotate}</span>
            </div>
            <div className={styles.keyGroup}>
              <kbd>Ctrl</kbd>
              <span>{r.controls.many}</span>
            </div>
          </div>
        </div>
      ),
    },
  ];

  return (
    <TourClient
      title={home.how.title}
      sub={home.how.sub}
      label={home.tour.label}
      prev={home.tour.prev}
      next={home.tour.next}
      slides={slides}
    />
  );
}
