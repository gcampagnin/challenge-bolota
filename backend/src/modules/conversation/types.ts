import { z } from 'zod';
import { ScientificArticle } from '../integrations/pubmed/types';
import { InventoryMatch } from '../integrations/inventory/types';

// Request context for tracking
export interface RequestContext {
  requestId: string;
  userId?: string;
}

// Input DTOs
export const conversationInputSchema = z.object({
  message: z.string().min(1, 'Message is required').max(1000, 'Message too long'),
  species: z.enum(['canine', 'feline', 'equine']).optional(),
});

export type ConversationInput = z.infer<typeof conversationInputSchema>;

export const availabilityRequestSchema = z.object({
  messageId: z.string().min(1, 'Message ID is required'),
  productName: z.string().min(1, 'Product name is required'),
  confirmation: z.string().optional(),
});

export type AvailabilityRequest = z.infer<typeof availabilityRequestSchema>;

// Response types
export interface ConversationResponse {
  messageId: string;
  type: 'scientific' | 'availability' | 'error';
  content: string;
  articles?: ScientificArticle[];
  availability?: AvailabilityInfo;
  followUp?: FollowUpQuestion;
  alert?: string;
  timestamp: string;
}

export interface AvailabilityInfo {
  found: boolean;
  available: boolean;
  product?: InventoryMatch;
  message: string;
}

export interface FollowUpQuestion {
  question: string;
  productName: string;
  messageId: string;
}

export interface AvailabilityResponse {
  messageId: string;
  type: 'availability';
  availability: AvailabilityInfo;
  alert: string;
  timestamp: string;
}

// Conversation state (ephemeral in-memory)
export interface ConversationState {
  messageId: string;
  userId: string;
  productName: string;
  scientificContent: string;
  articles: ScientificArticle[];
  createdAt: Date;
  expiresAt: Date;
}

// Intent detection
export type UserIntent = 'positive_confirmation' | 'negative_response' | 'ambiguous' | 'new_query';

export interface IntentResult {
  intent: UserIntent;
  confidence: number;
  matchedPattern?: string;
}

// Service interface
export interface ConversationService {
  handleMessage(ctx: RequestContext, input: ConversationInput): Promise<ConversationResponse>;
  triggerAvailabilityCheck(ctx: RequestContext, payload: AvailabilityRequest): Promise<AvailabilityResponse>;
}

// Constants
export const REGULATORY_ALERT = 'Uso somente com prescrição veterinária.';

export const POSITIVE_CONFIRMATION_PATTERNS = [
  /^sim$/i,
  /^s$/i,
  /^quero$/i,
  /^pode$/i,
  /^pode\s*mostrar$/i,
  /^mostrar$/i,
  /^ver\s*preço$/i,
  /^ver\s*estoque$/i,
  /^verificar$/i,
  /^consultar$/i,
  /^ok$/i,
  /^sim,?\s*(por favor|quero|pode)/i,
  /^claro$/i,
  /^com certeza$/i,
  /^por favor$/i,
  /^gostaria$/i,
  /^yes$/i,
];

export const NEGATIVE_RESPONSE_PATTERNS = [
  /^não$/i,
  /^n$/i,
  /^nao$/i,
  /^no$/i,
  /^não,?\s*obrigad[oa]$/i,
  /^obrigad[oa]$/i,
  /^talvez\s*depois$/i,
  /^depois$/i,
  /^agora\s*não$/i,
];
