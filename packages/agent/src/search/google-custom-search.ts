import type { SearchProvider, SearchResult } from './types.js';

interface GoogleCustomSearchResponse {
  items?: { title: string; snippet: string; link: string }[];
}

const TIMEOUT_MS = 10_000;

export function makeGoogleCustomSearchProvider(apiKey: string, cx: string): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const url = new URL('https://www.googleapis.com/customsearch/v1');
      url.searchParams.set('key', apiKey);
      url.searchParams.set('cx', cx);
      url.searchParams.set('q', query);

      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`Google Custom Search respondeu ${response.status}`);
      }

      const data = (await response.json()) as GoogleCustomSearchResponse;

      return (data.items ?? []).map((item) => ({
        title: item.title,
        snippet: item.snippet,
        url: item.link,
      }));
    },
  };
}
