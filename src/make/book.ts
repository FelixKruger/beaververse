// The sketchbook: a thousand words, and how each of them is drawn. It is the heaviest thing on the page and nobody needs it
// at the gate, so it is fetched once the town is open.
type Book = Pick<typeof import('../../shared/sketch.ts'), 'sketch' | 'tweak' | 'vary'> & Pick<typeof import('../../shared/isle-words.ts'), 'dream'>;
let book: Book | null = null, coming: Promise<Book> | null = null;

export function fetchBook(): Promise<Book> {
  return coming ??= Promise.all([import('../../shared/sketch.ts'), import('../../shared/isle-words.ts')])
    .then(([{ sketch, tweak, vary }, { dream }]) => (book = { sketch, tweak, vary, dream }), (error) => { coming = null; throw error; });
}
/** Look something up: at once when the book is here, otherwise as soon as it is. Null means it could not be fetched. */
export function lookUp(act: (book: Book | null) => void): void {
  if (book) act(book); else void fetchBook().then(act, () => act(null));
}
