import {
  IntentResult,
  POSITIVE_CONFIRMATION_PATTERNS,
  NEGATIVE_RESPONSE_PATTERNS,
} from './types';

/**
 * Detects user intent from message text.
 * Uses pattern matching for confirmation detection.
 */
export class IntentDetector {
  public detectIntent(message: string): IntentResult {
    const normalizedMessage = message.trim().toLowerCase();

    // Check for positive confirmations
    for (const pattern of POSITIVE_CONFIRMATION_PATTERNS) {
      if (pattern.test(normalizedMessage)) {
        return {
          intent: 'positive_confirmation',
          confidence: 0.9,
          matchedPattern: pattern.source,
        };
      }
    }

    // Check for negative responses
    for (const pattern of NEGATIVE_RESPONSE_PATTERNS) {
      if (pattern.test(normalizedMessage)) {
        return {
          intent: 'negative_response',
          confidence: 0.9,
          matchedPattern: pattern.source,
        };
      }
    }

    // Check if message looks like a new medication query
    const isMedicationQuery = this.detectMedicationQuery(normalizedMessage);
    if (isMedicationQuery) {
      return {
        intent: 'new_query',
        confidence: 0.7,
      };
    }

    // Default to ambiguous
    return {
      intent: 'ambiguous',
      confidence: 0.5,
    };
  }

  /**
   * Checks if message appears to be a medication query.
   * Looks for medication-related keywords or question patterns.
   */
  private detectMedicationQuery(message: string): boolean {
    const medicationIndicators = [
      /me\s*fale\s*sobre/i,
      /qual\s*(?:é|e)\s*(?:o|a)/i,
      /informações?\s*sobre/i,
      /como\s*(?:funciona|usar|administrar)/i,
      /indicações?\s*d[eo]/i,
      /preciso\s*saber/i,
      /efeitos?\s*(?:colaterais?|adversos?)/i,
      /dosagem/i,
      /posologia/i,
      /\?$/,
    ];

    return medicationIndicators.some((pattern) => pattern.test(message));
  }

  /**
   * Extracts potential medication name from a message.
   */
  public extractMedicationName(message: string): string | null {
    // Common patterns for medication queries
    const patterns = [
      /(?:me\s*fale\s*sobre|informações?\s*(?:sobre|de))\s+([a-záéíóúâêîôûãõç\s]+?)(?:\s*(?:para|em)\s*\w+)?$/i,
      /(?:qual\s*(?:é|e)\s*(?:o|a)|como\s*funciona)\s+([a-záéíóúâêîôûãõç\s]+)/i,
      /^([a-záéíóúâêîôûãõç]+(?:\s+\d+\s*mg)?)\s*[\?\.]?$/i,
    ];

    for (const pattern of patterns) {
      const match = message.trim().match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }

    // If no pattern matches, return the whole message if it looks like a simple word/term
    const cleanMessage = message.trim().replace(/[?.!]/g, '');
    if (cleanMessage.split(/\s+/).length <= 4) {
      return cleanMessage;
    }

    return null;
  }

  /**
   * Checks if user message is a positive confirmation.
   */
  public isPositiveConfirmation(message: string): boolean {
    const result = this.detectIntent(message);
    return result.intent === 'positive_confirmation' && result.confidence >= 0.7;
  }

  /**
   * Checks if user message is a negative response.
   */
  public isNegativeResponse(message: string): boolean {
    const result = this.detectIntent(message);
    return result.intent === 'negative_response' && result.confidence >= 0.7;
  }
}

export const createIntentDetector = (): IntentDetector => {
  return new IntentDetector();
};
