/**
 * The tests read the Japanese words (Japanese is the original), so the language 自動
 * resolves to Japanese whatever the machine's or jsdom's language is. A test of another
 * language names it in the settings or in `languages`.
 */
if (typeof navigator !== 'undefined') {
  Object.defineProperty(navigator, 'languages', { value: ['ja-JP'], configurable: true });
}

/**
 * jsdom has no pointer capture. Stubs for it keep a pointer gesture in a jsdom test from throwing
 * after the test is done (an unhandled error fails the run); no test reads the capture.
 */
if (typeof Element !== 'undefined' && !('setPointerCapture' in Element.prototype)) {
  Object.assign(Element.prototype, {
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
  });
}
