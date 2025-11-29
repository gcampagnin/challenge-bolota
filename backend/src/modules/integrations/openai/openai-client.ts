import OpenAI from 'openai';
import { structuredLogger } from '../../../infra/monitoring';
import {
  OpenAIClient,
  OpenAIConfig,
  VeterinaryQuestion,
  VeterinaryResponse,
  VETERINARY_SYSTEM_PROMPT,
  DEFAULT_DISCLAIMER,
} from './types';

const PERPLEXITY_BASE_URL = 'https://api.perplexity.ai';
const PERPLEXITY_DEFAULT_MODEL = 'sonar';

export class OpenAIClientImpl implements OpenAIClient {
  private readonly client: OpenAI | null;
  private readonly config: OpenAIConfig;
  private readonly enabled: boolean;

  constructor(config: Partial<OpenAIConfig> = {}) {
    const apiKey = config.apiKey || process.env.PERPLEXITY_API_KEY || process.env.OPENAI_API_KEY || '';

    this.config = {
      apiKey,
      model: config.model || process.env.PERPLEXITY_MODEL || PERPLEXITY_DEFAULT_MODEL,
      maxTokens: config.maxTokens || 2000,
      temperature: config.temperature || 0.7,
      baseURL: config.baseURL || PERPLEXITY_BASE_URL,
    };

    this.enabled = !!this.config.apiKey;

    if (this.enabled) {
      this.client = new OpenAI({
        apiKey: this.config.apiKey,
        baseURL: this.config.baseURL,
      });
      structuredLogger.info('Perplexity AI client initialized', {
        eventType: 'perplexity_client_initialized',
        model: this.config.model,
        baseURL: this.config.baseURL,
      });
    } else {
      this.client = null;
      structuredLogger.warn('Perplexity AI client disabled - no API key provided', {
        eventType: 'perplexity_client_disabled',
      });
    }
  }

  isAvailable(): boolean {
    return this.enabled && this.client !== null;
  }

  async generateVeterinaryResponse(question: VeterinaryQuestion): Promise<VeterinaryResponse> {
    if (!this.client) {
      return this.getFallbackResponse(question);
    }

    const startTime = Date.now();

    try {
      let userMessage = question.question;

      if (question.species && question.species !== 'general') {
        const speciesMap = {
          canine: 'cães',
          feline: 'gatos',
          equine: 'equinos',
        };
        userMessage = `[Espécie: ${speciesMap[question.species]}]\n\n${userMessage}`;
      }

      if (question.articles && question.articles.length > 0) {
        const articlesContext = question.articles
          .slice(0, 3)
          .map((a, i) => `${i + 1}. "${a.title}": ${a.summary?.substring(0, 200) || 'Sem resumo'}`)
          .join('\n');

        userMessage += `\n\n[Contexto científico do PubMed]:\n${articlesContext}`;
      }

      if (question.context) {
        userMessage += `\n\n[Contexto adicional]: ${question.context}`;
      }

      const completion = await this.client.chat.completions.create({
        model: this.config.model,
        messages: [
          {
            role: 'system',
            content: VETERINARY_SYSTEM_PROMPT,
          },
          {
            role: 'user',
            content: userMessage,
          },
        ],
        max_tokens: this.config.maxTokens,
        temperature: this.config.temperature,
      });

      const duration = Date.now() - startTime;
      const answer = completion.choices[0]?.message?.content || '';

      structuredLogger.info('Perplexity AI response generated', {
        eventType: 'perplexity_response_generated',
        model: this.config.model,
        tokensUsed: completion.usage?.total_tokens,
        durationMs: duration,
        species: question.species,
      });

      const topics = this.extractTopics(question.question, answer);

      return {
        answer: answer.trim(),
        topics,
        confidence: 'high',
        disclaimer: DEFAULT_DISCLAIMER,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      structuredLogger.error('Perplexity AI request failed', {
        eventType: 'perplexity_request_failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: duration,
      });

      return this.getFallbackResponse(question);
    }
  }

  private extractTopics(question: string, answer: string): string[] {
    const topics: string[] = [];
    const text = `${question} ${answer}`.toLowerCase();

    const topicPatterns: Record<string, RegExp> = {
      'indicações': /indica[çc][õo]|indicado|treatment|tratamento/i,
      'contraindicações': /contraindica|não deve|proibido|evitar/i,
      'dosagem': /dosagem|dose|posologia|mg\/kg|ml\/kg/i,
      'efeitos colaterais': /efeito.?colateral|adverse|reações adversas|toxicidade/i,
      'interações': /intera[çc][õo]|interag|concomitante/i,
      'precauções': /precau[çc]|cuidado|aten[çc][ãa]o|monitorar/i,
    };

    Object.entries(topicPatterns).forEach(([topic, pattern]) => {
      if (pattern.test(text)) {
        topics.push(topic);
      }
    });

    return topics.length > 0 ? topics : ['informação geral'];
  }

  private getFallbackResponse(question: VeterinaryQuestion): VeterinaryResponse {
    const speciesText = question.species === 'canine' ? 'cães' :
                       question.species === 'feline' ? 'gatos' :
                       question.species === 'equine' ? 'equinos' : 'animais';

    const fallbackAnswer = `Obrigado pela sua pergunta sobre ${speciesText}.

Para fornecer informações precisas e seguras, recomendo:

1. **Consultar a bula oficial** do medicamento em questão
2. **Verificar o Compêndio de Produtos Veterinários** do MAPA
3. **Consultar literatura científica** no PubMed para evidências atualizadas
4. **Contatar o fabricante** para dúvidas específicas sobre o produto

Se você tiver artigos científicos relevantes, posso ajudar a interpretá-los no contexto da sua pergunta.

${DEFAULT_DISCLAIMER}`;

    return {
      answer: fallbackAnswer,
      topics: ['consulta geral'],
      confidence: 'low',
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }
}

export const createOpenAIClient = (config?: Partial<OpenAIConfig>): OpenAIClient => {
  return new OpenAIClientImpl(config);
};
