import type {
  AuthCredentials,
  AuthToken,
  AuthenticatedUser,
  RegisterInput,
  ConversationInput,
  ConversationResponse,
  AvailabilityRequest,
  AvailabilityResponse,
} from '@/types';

const API_BASE_URL = '';

class ApiError extends Error {
  constructor(
    public status: number,
    public statusText: string,
    public data?: unknown
  ) {
    super(`API Error: ${status} ${statusText}`);
    this.name = 'ApiError';
  }
}

const getAuthToken = (): string | null => {
  return localStorage.getItem('auth_token');
};

const createHeaders = (includeAuth = true): HeadersInit => {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };

  if (includeAuth) {
    const token = getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  return headers;
};

const handleResponse = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    let errorData: unknown;
    try {
      errorData = await response.json();
    } catch {
      errorData = null;
    }
    throw new ApiError(response.status, response.statusText, errorData);
  }

  return response.json() as Promise<T>;
};

export const authApi = {
  login: async (credentials: AuthCredentials): Promise<AuthToken> => {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: createHeaders(false),
      body: JSON.stringify(credentials),
    });
    return handleResponse<AuthToken>(response);
  },

  register: async (input: RegisterInput): Promise<AuthToken> => {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: createHeaders(false),
      body: JSON.stringify(input),
    });
    return handleResponse<AuthToken>(response);
  },

  getProfile: async (): Promise<{ user: AuthenticatedUser }> => {
    const response = await fetch(`${API_BASE_URL}/auth/profile`, {
      method: 'GET',
      headers: createHeaders(),
    });
    return handleResponse<{ user: AuthenticatedUser }>(response);
  },
};

export const conversationApi = {
  sendMessage: async (input: ConversationInput): Promise<ConversationResponse> => {
    const response = await fetch(`${API_BASE_URL}/api/v1/messages`, {
      method: 'POST',
      headers: createHeaders(),
      body: JSON.stringify(input),
    });
    return handleResponse<ConversationResponse>(response);
  },

  checkAvailability: async (
    messageId: string,
    request: AvailabilityRequest
  ): Promise<AvailabilityResponse> => {
    const response = await fetch(
      `${API_BASE_URL}/api/v1/messages/${messageId}/availability`,
      {
        method: 'POST',
        headers: createHeaders(),
        body: JSON.stringify(request),
      }
    );
    return handleResponse<AvailabilityResponse>(response);
  },
};

export const healthApi = {
  check: async (): Promise<{ status: string }> => {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    return handleResponse<{ status: string }>(response);
  },
};

export { ApiError };
