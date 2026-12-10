/*
  Miejsce bazy na mapie z dawnego trybu 3D. Plan 2D z niego nie korzysta, ale stare projekty
  (localStorage, pliki eksportu) mają je zapisane, więc typ zostaje dla zgodności danych.
*/

/** Punkt (0,0) planu leżał w (x, z) świata gry, podłogi parteru na wysokości `elevation`. */
export interface Site {
  map: string;
  x: number;
  z: number;
  elevation: number;
}
