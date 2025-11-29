import {
  IntentResult,
  POSITIVE_CONFIRMATION_PATTERNS,
  NEGATIVE_RESPONSE_PATTERNS,
} from './types';

export class IntentDetector {
  public detectIntent(message: string): IntentResult {
    const normalizedMessage = message.trim().toLowerCase();

    for (const pattern of POSITIVE_CONFIRMATION_PATTERNS) {
      if (pattern.test(normalizedMessage)) {
        return {
          intent: 'positive_confirmation',
          confidence: 0.9,
          matchedPattern: pattern.source,
        };
      }
    }

    for (const pattern of NEGATIVE_RESPONSE_PATTERNS) {
      if (pattern.test(normalizedMessage)) {
        return {
          intent: 'negative_response',
          confidence: 0.9,
          matchedPattern: pattern.source,
        };
      }
    }

    const isMedicationQuery = this.detectMedicationQuery(normalizedMessage);
    if (isMedicationQuery) {
      return {
        intent: 'new_query',
        confidence: 0.7,
      };
    }

    return {
      intent: 'ambiguous',
      confidence: 0.5,
    };
  }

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

  public extractMedicationName(message: string): string | null {
    const trimmedMessage = message.trim();

    const pattern0 = /(?:indica[çc][õo]es|contraindica[çc][õo]es|efeitos?(?:\s+colaterais?)?|posologia|dosagem)\s+(?:d[oa]s?\s+)?([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][a-záéíóúâêîôûãõç]+(?:\s+\d+\s*(?:mg|ml|g|mcg))?)/i;
    let match = trimmedMessage.match(pattern0);
    if (match && match[1]) {
      let extracted = match[1].trim();
      extracted = extracted.split(/\s+(?:para|em|nos?|nas?)\s+/i)[0].trim();
      if (extracted.length > 2) {
        return extracted;
      }
    }

    const pattern0b = /disponibilidade\s+(?:d[eo]\s+)?([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][a-záéíóúâêîôûãõç]+(?:\s+\d+\s*(?:mg|ml|g|mcg))?)/i;
    match = trimmedMessage.match(pattern0b);
    if (match && match[1]) {
      return match[1].trim();
    }

    const pattern0c = /(?:recomendar?|sugerir?|indica)\s+(?:o\s+|a\s+)?([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][a-záéíóúâêîôûãõç]+(?:\s+\d+\s*(?:mg|ml|g|mcg))?)/i;
    match = trimmedMessage.match(pattern0c);
    if (match && match[1]) {
      return match[1].trim();
    }

    let pattern1a = /me\s*fale\s*sobre\s+(?:o\s+|a\s+)?([a-záéíóúâêîôûãõç]+(?:\s+[a-záéíóúâêîôûãõç]+)*?)(?:\s+(?:para|em)\s+\w+)?/i;
    match = trimmedMessage.match(pattern1a);
    if (match && match[1]) {
      let extracted = match[1].trim();
      extracted = extracted.replace(/^(o|a|os|as|de|da|do|das|dos)\s+/i, '').trim();
      extracted = extracted.split(/\s+(?:para|em)\s+/i)[0].trim();
      if (extracted.length > 0) {
        return extracted;
      }
    }

    const pattern1b = /informações?\s+(?:sobre|de)\s+(?:o\s+|a\s+)?([a-záéíóúâêîôûãõçA-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ]+(?:\s+[a-záéíóúâêîôûãõçA-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ]+)*?)(?:\s+(?:para|em)\s+\w+)?/i;
    match = trimmedMessage.match(pattern1b);
    if (match && match[1]) {
      let extracted = match[1].trim();
      extracted = extracted.replace(/^(o|a|os|as|de|da|do|das|dos)\s+/i, '').trim();
      extracted = extracted.split(/\s+(?:para|em)\s+/i)[0].trim();
      if (extracted.length > 0 && !extracted.toLowerCase().includes('informações')) {
        return extracted;
      }
    }

    const pattern2 = /(?:qual\s*(?:é|e)\s*(?:o|a)|como\s*funciona)\s+(?:o\s+|a\s+)?([a-záéíóúâêîôûãõç]+(?:\s+[a-záéíóúâêîôûãõç]+)*)/i;
    match = trimmedMessage.match(pattern2);
    if (match && match[1]) {
      const extracted = match[1].trim();
      const cleaned = extracted.replace(/^(o|a|os|as|de|da|do|das|dos)\s+/i, '').trim();
      if (cleaned.length > 0) {
        return cleaned;
      }
    }

    const pattern3 = /^([a-záéíóúâêîôûãõç]+(?:\s+\d+\s*(?:mg|ml|g))?)\s*[\?\.]?$/i;
    match = trimmedMessage.match(pattern3);
    if (match && match[1]) {
      return match[1].trim();
    }

    const capitalizedPattern = /([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][a-záéíóúâêîôûãõç]{3,}(?:\s+\d+\s*(?:mg|ml|g|mcg))?)/g;
    const capitalizedMatches = trimmedMessage.match(capitalizedPattern);
    if (capitalizedMatches && capitalizedMatches.length > 0) {
      const stopWords = ['Quais', 'Qual', 'Como', 'Tenho', 'Para', 'Quando', 'Onde', 'Porque', 'Pode', 'Você'];
      const filtered = capitalizedMatches.filter(w => !stopWords.includes(w) && w.length > 3);
      if (filtered.length > 0) {
        return filtered[0];
      }
    }

    const words = trimmedMessage.replace(/[?.!]/g, '').split(/\s+/);
    if (words.length <= 3 && words.length > 0) {
      const potentialName = words.join(' ').trim();
      if (potentialName.length > 2) {
        return potentialName;
      }
    }

    return null;
  }

  public isPositiveConfirmation(message: string): boolean {
    const result = this.detectIntent(message);
    return result.intent === 'positive_confirmation' && result.confidence >= 0.7;
  }

  public isNegativeResponse(message: string): boolean {
    const result = this.detectIntent(message);
    return result.intent === 'negative_response' && result.confidence >= 0.7;
  }
}

export const createIntentDetector = (): IntentDetector => {
  return new IntentDetector();
};
