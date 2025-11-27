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
   * Handles patterns like:
   * - "Me fale sobre o Apoquel" → "Apoquel"
   * - "Me fale sobre Amoxicilina para cães" → "Amoxicilina"
   * - "Informações sobre Apoquel" → "Apoquel"
   */
  public extractMedicationName(message: string): string | null {
    const trimmedMessage = message.trim();

    // Pattern 1: "Me fale sobre [o/a] [medicamento] [para/em espécie]"
    // Captures medication name, handling optional article (o/a) and species
    // Split into two patterns to handle "me fale sobre" and "informações sobre/de" separately
    let pattern1a = /me\s*fale\s*sobre\s+(?:o\s+|a\s+)?([a-záéíóúâêîôûãõç]+(?:\s+[a-záéíóúâêîôûãõç]+)*?)(?:\s+(?:para|em)\s+\w+)?/i;
    let match = trimmedMessage.match(pattern1a);
    if (match && match[1]) {
      let extracted = match[1].trim();
      // Remove common stop words
      extracted = extracted.replace(/^(o|a|os|as|de|da|do|das|dos)\s+/i, '').trim();
      // Stop at "para" or "em" if present
      extracted = extracted.split(/\s+(?:para|em)\s+/i)[0].trim();
      if (extracted.length > 0) {
        return extracted;
      }
    }

    // Pattern 1b: "Informações sobre/de [o/a] [medicamento]"
    // Use a more specific pattern that ensures we capture only after "sobre" or "de"
    const pattern1b = /informações?\s+(?:sobre|de)\s+(?:o\s+|a\s+)?([a-záéíóúâêîôûãõçA-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ]+(?:\s+[a-záéíóúâêîôûãõçA-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ]+)*?)(?:\s+(?:para|em)\s+\w+)?/i;
    match = trimmedMessage.match(pattern1b);
    if (match && match[1]) {
      let extracted = match[1].trim();
      // Remove common stop words
      extracted = extracted.replace(/^(o|a|os|as|de|da|do|das|dos)\s+/i, '').trim();
      // Stop at "para" or "em" if present
      extracted = extracted.split(/\s+(?:para|em)\s+/i)[0].trim();
      if (extracted.length > 0 && !extracted.toLowerCase().includes('informações')) {
        return extracted;
      }
    }

    // Pattern 2: "Qual é o/a [medicamento]" or "Como funciona [medicamento]"
    const pattern2 = /(?:qual\s*(?:é|e)\s*(?:o|a)|como\s*funciona)\s+(?:o\s+|a\s+)?([a-záéíóúâêîôûãõç]+(?:\s+[a-záéíóúâêîôûãõç]+)*)/i;
    match = trimmedMessage.match(pattern2);
    if (match && match[1]) {
      const extracted = match[1].trim();
      const cleaned = extracted.replace(/^(o|a|os|as|de|da|do|das|dos)\s+/i, '').trim();
      if (cleaned.length > 0) {
        return cleaned;
      }
    }

    // Pattern 3: Simple medication name with optional dosage (e.g., "Amoxicilina 500mg")
    const pattern3 = /^([a-záéíóúâêîôûãõç]+(?:\s+\d+\s*(?:mg|ml|g))?)\s*[\?\.]?$/i;
    match = trimmedMessage.match(pattern3);
    if (match && match[1]) {
      return match[1].trim();
    }

    // Pattern 4: Just the medication name (e.g., "Apoquel", "Amoxicilina")
    // If message is short (1-3 words), assume it's the medication name
    const words = trimmedMessage.replace(/[?.!]/g, '').split(/\s+/);
    if (words.length <= 3 && words.length > 0) {
      // Check if it looks like a medication name (starts with capital, or all lowercase)
      const potentialName = words.join(' ').trim();
      if (potentialName.length > 2) {
        return potentialName;
      }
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
