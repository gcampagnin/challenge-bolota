import { HttpError } from '../../../errors/http-error';
import {
  PubMedError,
  ScientificEvidence,
  MedicationQuery,
  RequestContext,
} from './types';

export interface PubMedErrorResult {
  isError: true;
  httpError: HttpError;
  userMessage: string;
  shouldRetry: boolean;
}

export interface PubMedSuccessResult {
  isError: false;
  data: ScientificEvidence;
}

export type PubMedResult = PubMedErrorResult | PubMedSuccessResult;

const USER_FRIENDLY_MESSAGES: Record<PubMedError['code'], string> = {
  TIMEOUT: 'A busca científica está demorando mais que o esperado. Por favor, tente novamente em alguns instantes.',
  NETWORK_ERROR: 'Não foi possível conectar ao banco de dados científico. Por favor, tente novamente mais tarde.',
  INVALID_RESPONSE: 'Houve um problema ao processar os resultados científicos. Nossa equipe foi notificada.',
  NO_RESULTS: 'Não foram encontrados artigos científicos para a consulta realizada.',
  RATE_LIMITED: 'O serviço de busca científica está temporariamente sobrecarregado. Por favor, aguarde alguns segundos.',
  UNKNOWN: 'Ocorreu um erro inesperado na busca científica. Por favor, tente novamente.',
};

const HTTP_STATUS_MAP: Record<PubMedError['code'], number> = {
  TIMEOUT: 504,
  NETWORK_ERROR: 502,
  INVALID_RESPONSE: 502,
  NO_RESULTS: 200,
  RATE_LIMITED: 503,
  UNKNOWN: 500,
};

export const handlePubMedError = (
  error: unknown,
  ctx: RequestContext,
  query: MedicationQuery
): PubMedErrorResult => {
  const pubMedError = extractPubMedError(error);

  console.error('PubMed integration error', {
    requestId: ctx.requestId,
    errorCode: pubMedError.code,
    errorMessage: pubMedError.message,
    query: query.term,
    retryable: pubMedError.retryable,
  });

  const userMessage = USER_FRIENDLY_MESSAGES[pubMedError.code];
  const statusCode = HTTP_STATUS_MAP[pubMedError.code];

  return {
    isError: true,
    httpError: new HttpError(statusCode, userMessage, {
      code: pubMedError.code,
      retryable: pubMedError.retryable,
    }),
    userMessage,
    shouldRetry: pubMedError.retryable,
  };
};

export const createEmptyEvidenceResponse = (query: MedicationQuery): ScientificEvidence => ({
  query,
  articles: [],
  retrievedAt: new Date().toISOString(),
});

export const createFallbackResponse = (
  query: MedicationQuery,
  errorCode: PubMedError['code']
): ScientificEvidence & { error: { code: string; message: string } } => ({
  query,
  articles: [],
  retrievedAt: new Date().toISOString(),
  error: {
    code: errorCode,
    message: USER_FRIENDLY_MESSAGES[errorCode],
  },
});

const extractPubMedError = (error: unknown): PubMedError => {
  if (error && typeof error === 'object' && 'pubMedError' in error) {
    return (error as { pubMedError: PubMedError }).pubMedError;
  }

  return {
    code: 'UNKNOWN',
    message: error instanceof Error ? error.message : 'Unknown error',
    retryable: false,
  };
};

export const isPubMedAvailable = async (
  checkFn: () => Promise<void>,
  ctx: RequestContext
): Promise<boolean> => {
  try {
    await checkFn();
    return true;
  } catch (error) {
    console.warn('PubMed availability check failed', {
      requestId: ctx.requestId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
};
