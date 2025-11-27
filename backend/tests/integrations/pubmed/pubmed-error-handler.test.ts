import { handlePubMedError, createEmptyEvidenceResponse, createFallbackResponse } from '../../../src/modules/integrations/pubmed/pubmed-error-handler';
import { MedicationQuery, RequestContext, PubMedError } from '../../../src/modules/integrations/pubmed/types';

describe('PubMed Error Handler', () => {
  const testContext: RequestContext = { requestId: 'test-123', userId: 'user-1' };
  const testQuery: MedicationQuery = { term: 'amoxicillin', species: 'canine' };

  describe('handlePubMedError', () => {
    it('should return friendly message for TIMEOUT error', () => {
      const error = createErrorWithPubMedCode('TIMEOUT', 'Connection timed out', true);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(504);
      expect(result.userMessage).toContain('demorando mais que o esperado');
      expect(result.shouldRetry).toBe(true);
    });

    it('should return friendly message for NETWORK_ERROR', () => {
      const error = createErrorWithPubMedCode('NETWORK_ERROR', 'DNS lookup failed', true);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(502);
      expect(result.userMessage).toContain('Não foi possível conectar');
      expect(result.shouldRetry).toBe(true);
    });

    it('should return friendly message for INVALID_RESPONSE', () => {
      const error = createErrorWithPubMedCode('INVALID_RESPONSE', 'Schema validation failed', false);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(502);
      expect(result.userMessage).toContain('problema ao processar');
      expect(result.shouldRetry).toBe(false);
    });

    it('should return friendly message for NO_RESULTS', () => {
      const error = createErrorWithPubMedCode('NO_RESULTS', 'No articles found', false);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(200);
      expect(result.userMessage).toContain('Não foram encontrados artigos');
      expect(result.shouldRetry).toBe(false);
    });

    it('should return friendly message for RATE_LIMITED', () => {
      const error = createErrorWithPubMedCode('RATE_LIMITED', 'Too many requests', true);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(503);
      expect(result.userMessage).toContain('sobrecarregado');
      expect(result.shouldRetry).toBe(true);
    });

    it('should return generic message for UNKNOWN error', () => {
      const error = createErrorWithPubMedCode('UNKNOWN', 'Unexpected failure', false);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(500);
      expect(result.userMessage).toContain('erro inesperado');
      expect(result.shouldRetry).toBe(false);
    });

    it('should handle error without pubMedError property', () => {
      const genericError = new Error('Generic error');

      const result = handlePubMedError(genericError, testContext, testQuery);

      expect(result.isError).toBe(true);
      expect(result.httpError.statusCode).toBe(500);
      expect(result.shouldRetry).toBe(false);
    });

    it('should include error details in HttpError', () => {
      const error = createErrorWithPubMedCode('TIMEOUT', 'Timed out', true);

      const result = handlePubMedError(error, testContext, testQuery);

      expect(result.httpError.details).toEqual({
        code: 'TIMEOUT',
        retryable: true,
      });
    });
  });

  describe('createEmptyEvidenceResponse', () => {
    it('should create response with empty articles array', () => {
      const result = createEmptyEvidenceResponse(testQuery);

      expect(result.query).toEqual(testQuery);
      expect(result.articles).toHaveLength(0);
      expect(result.retrievedAt).toBeDefined();
    });

    it('should include ISO timestamp', () => {
      const before = new Date().toISOString();
      const result = createEmptyEvidenceResponse(testQuery);
      const after = new Date().toISOString();

      expect(result.retrievedAt >= before).toBe(true);
      expect(result.retrievedAt <= after).toBe(true);
    });
  });

  describe('createFallbackResponse', () => {
    it('should create response with error information', () => {
      const result = createFallbackResponse(testQuery, 'TIMEOUT');

      expect(result.query).toEqual(testQuery);
      expect(result.articles).toHaveLength(0);
      expect(result.error.code).toBe('TIMEOUT');
      expect(result.error.message).toContain('demorando mais que o esperado');
    });

    it('should work for all error codes', () => {
      const errorCodes: PubMedError['code'][] = [
        'TIMEOUT',
        'NETWORK_ERROR',
        'INVALID_RESPONSE',
        'NO_RESULTS',
        'RATE_LIMITED',
        'UNKNOWN',
      ];

      for (const code of errorCodes) {
        const result = createFallbackResponse(testQuery, code);
        expect(result.error.code).toBe(code);
        expect(result.error.message).toBeTruthy();
      }
    });
  });
});

// Helper function to create error with PubMed error property
function createErrorWithPubMedCode(
  code: PubMedError['code'],
  message: string,
  retryable: boolean
): Error & { pubMedError: PubMedError } {
  const error = new Error(message) as Error & { pubMedError: PubMedError };
  error.pubMedError = { code, message, retryable };
  return error;
}
