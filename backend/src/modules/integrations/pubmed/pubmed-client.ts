import axios, { AxiosInstance, AxiosError } from 'axios';
import {
  MedicationQuery,
  RequestContext,
  ScientificArticle,
  ScientificEvidence,
  PubMedClient,
  PubMedClientConfig,
  PubMedError,
  createPubMedError,
  defaultPubMedConfig,
  pubMedSearchResultSchema,
  pubMedSummaryResultSchema,
  pubMedArticleSummarySchema,
} from './types';

const VETERINARY_FILTER = '(veterinary[Filter] OR veterinary[MeSH Terms])';
const PORTUGUESE_LANGUAGE_FILTER = '(Portuguese[Language] OR por[Language] OR "português"[Language] OR "portuguese"[Language])';
const MAX_ARTICLES = 5;

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Builds PubMed search query that prioritizes Portuguese language articles.
 * Uses field-specific search for better results with Portuguese terms.
 * If no results with veterinary filter, will try without it.
 */
const buildSearchQuery = (query: MedicationQuery, includeVeterinaryFilter: boolean = true, includeLanguageFilter: boolean = true): string => {
  const term = query.term.trim();

  // For Portuguese terms, use [Title/Abstract] to search in title and abstract fields
  // This helps find articles that mention the term even if not in MeSH terms
  // Use [All Fields] as fallback to search everywhere
  const searchTerm = `(${term}[Title/Abstract] OR ${term}[All Fields])`;
  const parts: string[] = [searchTerm];

  if (query.species) {
    const speciesTerms: Record<string, string> = {
      canine: 'dogs[MeSH Terms]',
      feline: 'cats[MeSH Terms]',
      equine: 'horses[MeSH Terms]',
    };
    parts.push(speciesTerms[query.species]);
  }

  if (includeVeterinaryFilter) {
    parts.push(VETERINARY_FILTER);
  }

  // Add Portuguese language filter to prioritize articles in Portuguese
  if (includeLanguageFilter) {
    parts.push(PORTUGUESE_LANGUAGE_FILTER);
  }

  return parts.join(' AND ');
};

export class PubMedClientImpl implements PubMedClient {
  private readonly httpClient: AxiosInstance;
  private readonly config: PubMedClientConfig;

  constructor(config: Partial<PubMedClientConfig> = {}) {
    this.config = { ...defaultPubMedConfig, ...config };
    this.httpClient = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeoutMs,
    });
  }

  public async searchArticles(ctx: RequestContext, query: MedicationQuery): Promise<ScientificEvidence> {
    const limit = Math.min(query.limit ?? MAX_ARTICLES, MAX_ARTICLES);
    let articleIds: string[] = [];
    let allArticleIds: string[] = [];

    // Strategy: Try multiple combinations prioritizing Portuguese articles
    // 1. Try with Portuguese language filter (no veterinary filter first - less restrictive)
    let searchQuery = buildSearchQuery(query, false, true);
    console.log('PubMed search initiated (Portuguese language priority)', {
      requestId: ctx.requestId,
      query: searchQuery,
      limit,
    });
    articleIds = await this.executeSearch(ctx, searchQuery, limit);
    allArticleIds.push(...articleIds);

    // 2. If we have some Portuguese articles but not enough, try with veterinary filter
    if (articleIds.length > 0 && articleIds.length < limit) {
      const remaining = limit - articleIds.length;
      searchQuery = buildSearchQuery(query, true, true);
      const additionalIds = await this.executeSearch(ctx, searchQuery, remaining);
      // Add only new IDs
      additionalIds.forEach(id => {
        if (!allArticleIds.includes(id)) {
          allArticleIds.push(id);
        }
      });
    } else if (articleIds.length === 0) {
      // 3. If no Portuguese articles, try with veterinary filter + Portuguese
      console.log('No Portuguese articles found, trying with veterinary filter', {
        requestId: ctx.requestId,
      });
      searchQuery = buildSearchQuery(query, true, true);
      articleIds = await this.executeSearch(ctx, searchQuery, limit);
      allArticleIds.push(...articleIds);
    }

    // 4. If still not enough results, try any language (fallback)
    if (allArticleIds.length < limit) {
      console.log('Not enough Portuguese articles, adding any-language results', {
        requestId: ctx.requestId,
        currentCount: allArticleIds.length,
        targetLimit: limit,
      });
      searchQuery = buildSearchQuery(query, true, false);
      const anyLanguageIds = await this.executeSearch(ctx, searchQuery, limit);
      // Add only new IDs, prioritizing Portuguese ones we already have
      anyLanguageIds.forEach(id => {
        if (!allArticleIds.includes(id) && allArticleIds.length < limit) {
          allArticleIds.push(id);
        }
      });
    }

    // Use the collected IDs (Portuguese first, then any language)
    articleIds = allArticleIds.slice(0, limit);

    if (articleIds.length === 0) {
      console.log('PubMed search returned no results', {
        requestId: ctx.requestId,
        query: searchQuery,
      });
      return {
        query,
        articles: [],
        retrievedAt: new Date().toISOString(),
      };
    }

    const articles = await this.fetchSummaries(ctx, articleIds);

    console.log('PubMed search completed', {
      requestId: ctx.requestId,
      articlesFound: articles.length,
      totalIdsFound: allArticleIds.length,
    });

    return {
      query,
      articles,
      retrievedAt: new Date().toISOString(),
    };
  }

  public async fetchSummary(ctx: RequestContext, articleId: string): Promise<ScientificArticle> {
    const articles = await this.fetchSummaries(ctx, [articleId]);
    if (articles.length === 0) {
      const error = createPubMedError('NO_RESULTS', `Article not found: ${articleId}`, false);
      throw this.createPubMedException(error);
    }
    return articles[0];
  }

  private async executeSearch(ctx: RequestContext, query: string, limit: number): Promise<string[]> {
    const params = new URLSearchParams({
      db: 'pubmed',
      term: query,
      retmax: limit.toString(),
      retmode: 'json',
      sort: 'relevance',
    });

    if (this.config.apiKey) {
      params.append('api_key', this.config.apiKey);
    }

    const response = await this.executeWithRetry(
      ctx,
      async () => this.httpClient.get(`/esearch.fcgi?${params.toString()}`),
      'esearch'
    );

    const parsed = pubMedSearchResultSchema.safeParse(response.data);
    if (!parsed.success) {
      console.error('Invalid PubMed search response', {
        requestId: ctx.requestId,
        errors: parsed.error.flatten(),
      });
      const error = createPubMedError('INVALID_RESPONSE', 'Invalid response from PubMed search', false);
      throw this.createPubMedException(error);
    }

    return parsed.data.esearchresult.idlist;
  }

  private async fetchSummaries(ctx: RequestContext, articleIds: string[]): Promise<ScientificArticle[]> {
    if (articleIds.length === 0) {
      return [];
    }

    const params = new URLSearchParams({
      db: 'pubmed',
      id: articleIds.join(','),
      retmode: 'json',
    });

    if (this.config.apiKey) {
      params.append('api_key', this.config.apiKey);
    }

    const response = await this.executeWithRetry(
      ctx,
      async () => this.httpClient.get(`/esummary.fcgi?${params.toString()}`),
      'esummary'
    );

    const parsed = pubMedSummaryResultSchema.safeParse(response.data);
    if (!parsed.success) {
      console.error('Invalid PubMed summary response', {
        requestId: ctx.requestId,
        errors: parsed.error.flatten(),
      });
      const error = createPubMedError('INVALID_RESPONSE', 'Invalid response from PubMed summary', false);
      throw this.createPubMedException(error);
    }

    const articles: ScientificArticle[] = [];
    const resultData = parsed.data.result;

    for (const articleId of articleIds) {
      const rawArticle = resultData[articleId];
      if (!rawArticle || typeof rawArticle !== 'object') {
        continue;
      }

      const articleParsed = pubMedArticleSummarySchema.safeParse(rawArticle);
      if (!articleParsed.success) {
        console.warn('Failed to parse article', {
          requestId: ctx.requestId,
          articleId,
          errors: articleParsed.error.flatten(),
        });
        continue;
      }

      const article = articleParsed.data;
      articles.push(this.normalizeArticle(article));
    }

    return articles;
  }

  private normalizeArticle(raw: {
    uid: string;
    title: string;
    authors: Array<{ name: string; authtype?: string }>;
    pubdate: string;
    source: string;
    abstract?: string;
    abstracttext?: string;
  }): ScientificArticle {
    const authorNames = raw.authors
      .slice(0, 3)
      .map((author) => author.name);

    if (raw.authors.length > 3) {
      authorNames.push('et al.');
    }

    // Build summary: prefer abstract (check both abstract and abstracttext fields), fallback to journal info
    let summary = '';
    const abstractText = (raw.abstract || raw.abstracttext || '').trim();

    if (abstractText.length > 0) {
      // Truncate abstract to first 200 characters for brevity
      summary = abstractText.length > 200
        ? abstractText.substring(0, 200) + '...'
        : abstractText;
    } else {
      summary = `Publicado em ${raw.source || 'revista não especificada'}`;
    }

    return {
      id: raw.uid,
      title: raw.title || 'Artigo sem título',
      authors: authorNames.length > 0 ? authorNames : ['Autor não disponível'],
      summary,
      publicationDate: raw.pubdate || 'Data não disponível',
      link: `https://pubmed.ncbi.nlm.nih.gov/${raw.uid}/`,
    };
  }

  private async executeWithRetry<T>(
    ctx: RequestContext,
    operation: () => Promise<T>,
    operationName: string
  ): Promise<T> {
    let lastError: Error | null = null;
    let attempt = 0;

    while (attempt <= this.config.maxRetries) {
      try {
        const startTime = Date.now();
        const result = await operation();
        const duration = Date.now() - startTime;

        console.log('PubMed API call succeeded', {
          requestId: ctx.requestId,
          operation: operationName,
          attempt: attempt + 1,
          durationMs: duration,
        });

        return result;
      } catch (error) {
        lastError = error as Error;
        const pubMedError = this.classifyError(error as Error);

        console.warn('PubMed API call failed', {
          requestId: ctx.requestId,
          operation: operationName,
          attempt: attempt + 1,
          error: pubMedError.code,
          message: pubMedError.message,
          retryable: pubMedError.retryable,
        });

        if (!pubMedError.retryable || attempt >= this.config.maxRetries) {
          throw this.createPubMedException(pubMedError);
        }

        const backoffDelay = this.config.retryDelayMs * Math.pow(2, attempt);
        await delay(backoffDelay);
        attempt++;
      }
    }

    throw lastError;
  }

  private classifyError(error: Error): PubMedError {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;

      if (axiosError.code === 'ECONNABORTED' || axiosError.code === 'ETIMEDOUT') {
        return createPubMedError('TIMEOUT', 'Request to PubMed timed out', true);
      }

      if (!axiosError.response) {
        return createPubMedError('NETWORK_ERROR', 'Unable to connect to PubMed', true);
      }

      const status = axiosError.response.status;
      if (status === 429) {
        return createPubMedError('RATE_LIMITED', 'PubMed rate limit exceeded', true);
      }

      if (status >= 500) {
        return createPubMedError('NETWORK_ERROR', `PubMed server error: ${status}`, true);
      }

      return createPubMedError('INVALID_RESPONSE', `PubMed returned status ${status}`, false);
    }

    return createPubMedError('UNKNOWN', error.message || 'Unknown error occurred', false);
  }

  private createPubMedException(error: PubMedError): Error & { pubMedError: PubMedError } {
    const exception = new Error(error.message) as Error & { pubMedError: PubMedError };
    exception.pubMedError = error;
    return exception;
  }
}

export const createPubMedClient = (config: Partial<PubMedClientConfig> = {}): PubMedClient => {
  return new PubMedClientImpl(config);
};
