// Simule Chrome 109 / Firefox 115 : supprime, dans la page et dans les workers Blob, les API apparues après.
export const strip = `(() => { const G = globalThis, del = (o, l) => { if (o) for (const k of l) { try { delete o[k]; } catch {} } };
del(Promise, ['withResolvers', 'try']); del(G.URL, ['parse', 'canParse']); del(Uint8Array, ['fromBase64', 'fromHex']); del(Uint8Array.prototype, ['toBase64', 'toHex', 'setFromBase64', 'setFromHex']);
del(Array, ['fromAsync']); del(Array.prototype, ['toSorted', 'toReversed', 'toSpliced', 'with']); del(Object.getPrototypeOf(Uint8Array.prototype), ['toSorted', 'toReversed', 'with']);
del(Object, ['groupBy']); del(Map, ['groupBy']); for (const C of [Map, WeakMap]) del(C.prototype, ['getOrInsert', 'getOrInsertComputed']);
del(Set.prototype, ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']);
if (G.Iterator) { const P = Iterator.prototype; del(P, ['map', 'filter', 'take', 'drop', 'flatMap', 'reduce', 'toArray', 'forEach', 'some', 'every', 'find', Symbol.dispose]); }
del(G, ['Iterator', 'Float16Array', 'SuppressedError', 'DisposableStack', 'AsyncDisposableStack', 'ImageDecoder', 'scheduler', 'Temporal', 'Translator', 'CloseWatcher', 'EditContext']); del(Math, ['sumPrecise', 'f16round']); del(Atomics, ['waitAsync', 'pause']);
del(ArrayBuffer.prototype, ['transfer', 'transferToFixedLength', 'resize', 'detached', 'resizable', 'maxByteLength']); del(String.prototype, ['isWellFormed', 'toWellFormed']); del(RegExp, ['escape']); del(Error, ['isError', 'captureStackTrace']);
del(JSON, ['rawJSON', 'isRawJSON']); del(G.Response?.prototype, ['bytes']); del(G.Request?.prototype, ['bytes']); del(G.Blob?.prototype, ['bytes']); del(G.ReadableStream?.prototype, [Symbol.asyncIterator, 'values']); del(G.ReadableStream, ['from']); del(G.AbortSignal, ['any']);
del(G.Navigator?.prototype, ['gpu']); del(G.WorkerNavigator?.prototype, ['gpu']); del(G.Element?.prototype, ['setHTMLUnsafe', 'getHTML', 'checkVisibility', 'moveBefore', 'togglePopover']); del(G.HTMLElement?.prototype, ['showPopover', 'hidePopover', 'togglePopover', 'popover']); del(Symbol, ['dispose', 'asyncDispose']);
del(G.CanvasRenderingContext2D?.prototype, ['letterSpacing', 'wordSpacing', 'fontKerning', 'filter', 'createConicGradient', 'reset', 'roundRect']); del(G.Document, ['parseHTMLUnsafe']); del(G.Intl, ['Segmenter', 'DurationFormat']); del(G.CSS, ['supports']);
})();`;
// À passer à page.addInitScript : nettoie la page et préfixe chaque Blob JavaScript (sources de workers).
export const init = `${strip}
{ const mk = URL.createObjectURL; URL.createObjectURL = b => mk.call(URL, b instanceof Blob && /javascript/.test(b.type) ? new Blob([${JSON.stringify(strip)}, b], { type: b.type }) : b);
  window.__workers = 0; const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); window.__workers++; } terminate() { if (!this.__t) { this.__t = 1; window.__workers--; } super.terminate(); } }; }`;
