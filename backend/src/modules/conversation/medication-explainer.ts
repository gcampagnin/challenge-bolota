/**
 * Medication Explainer Service
 * Generates brief explanations about veterinary medications based on PubMed articles.
 */

import { ScientificArticle } from '../integrations/pubmed/types';

/**
 * Normalizes medication name for matching
 */
function normalizeMedicationName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .replace(/[^a-z0-9\s]/g, '') // Remove special chars
    .replace(/\s+/g, ' '); // Normalize spaces
}

/**
 * Extracts medication category from article content
 */
function extractCategory(articles: ScientificArticle[]): string | null {
  const categoryKeywords: Record<string, string[]> = {
    'Antibiótico': ['antibiotic', 'antibiótico', 'antimicrobial', 'antimicrobiano', 'penicillin', 'penicilina', 'amoxicillin', 'amoxicilina', 'cephalosporin', 'cefalosporina', 'fluoroquinolone', 'fluoroquinolona'],
    'Analgésico': ['analgesic', 'analgésico', 'pain', 'dor', 'analgesia'],
    'Antipirético': ['antipyretic', 'antipirético', 'fever', 'febre'],
    'Anti-inflamatório': ['anti-inflammatory', 'anti-inflamatório', 'inflammation', 'inflamação', 'nsaid'],
    'Corticosteróide': ['corticosteroid', 'corticosteróide', 'prednisone', 'prednisona', 'dexamethasone', 'dexametasona'],
    'Antiparasitário': ['antiparasitic', 'antiparasitário', 'parasite', 'parasita', 'ivermectin', 'ivermectina', 'deworming', 'vermífugo'],
    'Antifúngico': ['antifungal', 'antifúngico', 'fungus', 'fungo'],
    'Antiviral': ['antiviral', 'antivírico', 'virus', 'vírus'],
  };

  const categoryCounts: Record<string, number> = {};

  articles.forEach(article => {
    const text = `${article.title} ${article.summary}`.toLowerCase();

    Object.entries(categoryKeywords).forEach(([category, keywords]) => {
      const matches = keywords.filter(keyword => text.includes(keyword.toLowerCase())).length;
      if (matches > 0) {
        categoryCounts[category] = (categoryCounts[category] || 0) + matches;
      }
    });
  });

  if (Object.keys(categoryCounts).length === 0) {
    return null;
  }

  // Return the category with most matches
  return Object.entries(categoryCounts)
    .sort(([, a], [, b]) => b - a)[0][0];
}

/**
 * Extracts common uses from article abstracts
 */
function extractCommonUses(articles: ScientificArticle[], medicationName: string): string[] {
  const uses: Set<string> = new Set();
  const normalizedMedication = normalizeMedicationName(medicationName);

  // Common use patterns in Portuguese and English
  const usePatterns = [
    { pattern: /tratamento de ([^.,;]+)/gi, lang: 'pt' },
    { pattern: /treatment of ([^.,;]+)/gi, lang: 'en' },
    { pattern: /indicated for ([^.,;]+)/gi, lang: 'en' },
    { pattern: /indicado para ([^.,;]+)/gi, lang: 'pt' },
    { pattern: /used for ([^.,;]+)/gi, lang: 'en' },
    { pattern: /usado para ([^.,;]+)/gi, lang: 'pt' },
    { pattern: /indicação[^:]*:\s*([^.,;]+)/gi, lang: 'pt' },
  ];

  articles.forEach(article => {
    const text = `${article.title} ${article.summary}`;

    usePatterns.forEach(({ pattern }) => {
      const matches = text.matchAll(pattern);
      for (const match of matches) {
        if (match[1]) {
          const use = match[1].trim()
            .replace(/^(para|for|em|in|de|of)\s+/i, '')
            .replace(/\s+/g, ' ')
            .substring(0, 100); // Limit length

          if (use.length > 5 && use.length < 100) {
            uses.add(use);
          }
        }
      }
    });
  });

  // Convert to array and limit to most relevant
  const usesArray = Array.from(uses)
    .filter(use => {
      const normalized = normalizeMedicationName(use);
      // Filter out uses that are too similar to medication name
      return !normalized.includes(normalizedMedication) &&
             !normalizedMedication.includes(normalized);
    })
    .slice(0, 5); // Limit to 5 uses

  return usesArray;
}

/**
 * Extracts species information from articles
 */
function extractSpecies(articles: ScientificArticle[]): string[] {
  const speciesKeywords: Record<string, string[]> = {
    'caninos': ['dog', 'cão', 'canine', 'canino', 'dogs', 'cães', 'canis'],
    'felinos': ['cat', 'gato', 'feline', 'felino', 'cats', 'gatos', 'felis'],
    'equinos': ['horse', 'cavalo', 'equine', 'equino', 'horses', 'cavalos', 'equus'],
  };

  const speciesCounts: Record<string, number> = {};

  articles.forEach(article => {
    const text = `${article.title} ${article.summary}`.toLowerCase();

    Object.entries(speciesKeywords).forEach(([species, keywords]) => {
      const matches = keywords.filter(keyword => text.includes(keyword.toLowerCase())).length;
      if (matches > 0) {
        speciesCounts[species] = (speciesCounts[species] || 0) + matches;
      }
    });
  });

  // Return species with at least one match
  return Object.entries(speciesCounts)
    .filter(([, count]) => count > 0)
    .map(([species]) => species);
}

/**
 * Generates a brief explanation about a medication based on PubMed articles
 */
export function generateMedicationExplanation(
  medicationName: string,
  articles: ScientificArticle[],
  species?: 'canine' | 'feline' | 'equine'
): string {
  if (articles.length === 0) {
    // Fallback when no articles available
    const speciesText = species === 'canine' ? 'para cães' :
                       species === 'feline' ? 'para gatos' :
                       species === 'equine' ? 'para equinos' : '';

    return `${medicationName}${speciesText ? ` ${speciesText}` : ''} é um medicamento veterinário utilizado no tratamento de diversas condições. ` +
           `É importante consultar um veterinário para obter informações específicas sobre indicações, dosagem e contraindicações.`;
  }

  // Extract information from articles
  const category = extractCategory(articles);
  const commonUses = extractCommonUses(articles, medicationName);
  const articleSpecies = extractSpecies(articles);

  // Build explanation
  let explanation = `${medicationName.charAt(0).toUpperCase() + medicationName.slice(1)}`;

  // Add category if found
  if (category) {
    explanation += ` é um ${category.toLowerCase()}`;
  } else {
    explanation += ` é um medicamento veterinário`;
  }

  // Add species information
  const speciesText = species === 'canine' ? 'cães' :
                     species === 'feline' ? 'gatos' :
                     species === 'equine' ? 'equinos' : null;

  if (speciesText && articleSpecies.length > 0) {
    const speciesMatch = speciesText === 'cães' ? 'caninos' :
                        speciesText === 'gatos' ? 'felinos' :
                        'equinos';

    if (articleSpecies.includes(speciesMatch)) {
      explanation += ` indicado para ${speciesText}`;
    } else if (articleSpecies.length > 0) {
      explanation += ` indicado para ${articleSpecies.join(' e ')}`;
    }
  } else if (articleSpecies.length > 0) {
    explanation += ` indicado para ${articleSpecies.join(' e ')}`;
  }

  explanation += '. ';

  // Add common uses if found
  if (commonUses.length > 0) {
    explanation += `É comumente utilizado no tratamento de: ${commonUses.slice(0, 3).join(', ')}. `;
  } else {
    explanation += `Baseado nos artigos científicos encontrados, este medicamento é utilizado em diversas condições veterinárias. `;
  }

  // Add note about consulting veterinarian
  explanation += `É importante consultar um veterinário para obter informações específicas sobre indicações, dosagem e contraindicações.`;

  return explanation;
}
