const segments = new Intl.Segmenter('ja', { granularity: 'grapheme' });

export function userInitial(name?: string | null): string {
  return (
    segments
      .segment(name?.trim() ?? '')
      [Symbol.iterator]()
      .next().value?.segment ?? '人'
  );
}
