import { addIcon } from 'obsidian';

/**
 * The ZZMind mark for the ribbon, the file menu and the view's tab: the two Zs of the app icon
 * without its round background, in the theme's
 * text colour. Obsidian draws an added icon in a 0 0 100 100 box; the path keeps the app icon's
 * coordinates and is fitted to that box here.
 */
const ZZMIND_MARK =
  '<path fill="currentColor" stroke="none" ' +
  'transform="translate(50 50) scale(0.0472 -0.0472) translate(-1927 -1828.5)" ' +
  'd="' +
  'M2025 2642 c 110 -50 175 -148 175 -262 c 0 -80 -17 -117 -103 -234 c -37 -49 -73 -98 -81 -110 c -14 -21 -14 -21 -21 -1 c -22 63 -33 84 -64 118 c -19 21 -53 48 -75 60 c -39 21 -56 22 -386 27 c -385 6 -375 4 -443 79 c -75 83 -74 190 1 273 c 72 80 63 78 532 76 c 409 -3 416 -3 465 -26 z ' +
  'M2735 2646 c 61 -28 87 -56 116 -120 c 17 -39 20 -61 16 -103 c -7 -66 -29 -106 -149 -269 c -52 -71 -142 -194 -199 -274 c -58 -80 -140 -193 -183 -252 l -77 -108 l -101 0 c -118 0 -156 14 -199 73 c -24 33 -29 50 -29 97 c 0 63 -7 51 208 352 c 146 203 157 228 157 343 c -1 76 -5 99 -27 146 c -14 31 -43 75 -63 98 l -37 41 l 258 0 c 251 0 261 -1 309 -24 z ' +
  'M1828 2117 c 53 -34 82 -91 82 -156 c 0 -56 -5 -65 -201 -333 c -61 -84 -122 -176 -136 -205 c -54 -116 -35 -263 47 -371 c 22 -29 40 -55 40 -57 c 0 -10 -476 -5 -515 6 c -82 23 -144 87 -167 173 c -16 61 2 136 50 203 c 124 176 529 732 546 751 c 20 23 26 24 117 20 c 85 -3 101 -7 137 -31 z ' +
  'M1858 1595 c 8 -30 28 -61 59 -94 c 75 -77 98 -81 462 -81 c 180 0 321 -4 343 -10 c 120 -34 180 -187 117 -300 c -28 -51 -89 -97 -145 -110 c -56 -14 -737 -12 -809 1 c -72 13 -103 29 -157 77 c -55 50 -88 121 -88 193 c 0 70 13 110 59 175 c 108 155 137 194 141 194 c 3 0 11 -20 18 -45 z' +
  '"/>';

export function registerMapIcon(id: string) {
  addIcon(id, ZZMIND_MARK);
}
