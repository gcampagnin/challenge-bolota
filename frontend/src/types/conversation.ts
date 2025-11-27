export type Species = 'canine' | 'feline' | 'equine';

export interface ConversationInput {
  message: string;
  species?: Species;
}

export interface ScientificArticle {
  id: string;
  title: string;
  authors: string[];
  summary: string;
  publicationDate: string;
  link: string;
}

export interface InventoryMatch {
  productId: string;
  name: string;
  price: number;
  stock: number;
  lastUpdated: string;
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

export interface AvailabilityRequest {
  productName: string;
  confirmation?: string;
}

export interface AvailabilityResponse {
  messageId: string;
  type: 'availability';
  availability: AvailabilityInfo;
  alert: string;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  articles?: ScientificArticle[];
  availability?: AvailabilityInfo;
  followUp?: FollowUpQuestion;
  alert?: string;
  isError?: boolean;
}
