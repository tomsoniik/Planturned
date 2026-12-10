/**
 * Ustawienia sceny zapisane przez stary widok 3D. Zostają tylko po to, żeby
 * wczytać starsze projekty: skybase (mode 'sky') zamieniamy na piętra planu.
 */
export interface SceneSettings {
  time: 'day' | 'dusk' | 'night';
  mode: 'ground' | 'sky';
  /** Wysokość platformy skybase nad terenem, w metrach. */
  skyHeight: number;
}
