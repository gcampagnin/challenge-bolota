import { IntentDetector, createIntentDetector } from '../../src/modules/conversation/intent-detector';

describe('IntentDetector', () => {
  let detector: IntentDetector;

  beforeEach(() => {
    detector = createIntentDetector();
  });

  describe('detectIntent', () => {
    describe('positive confirmations', () => {
      const positiveMessages = [
        'sim',
        'Sim',
        'SIM',
        's',
        'S',
        'quero',
        'Quero',
        'pode',
        'pode mostrar',
        'Pode mostrar',
        'mostrar',
        'ver preço',
        'ver estoque',
        'verificar',
        'consultar',
        'ok',
        'OK',
        'sim, por favor',
        'sim, quero',
        'sim, pode',
        'claro',
        'com certeza',
        'por favor',
        'gostaria',
        'yes',
      ];

      it.each(positiveMessages)('should detect "%s" as positive confirmation', (message) => {
        const result = detector.detectIntent(message);
        expect(result.intent).toBe('positive_confirmation');
        expect(result.confidence).toBeGreaterThanOrEqual(0.7);
      });
    });

    describe('negative responses', () => {
      const negativeMessages = [
        'não',
        'Não',
        'NÃO',
        'n',
        'N',
        'nao',
        'no',
        'não, obrigado',
        'não, obrigada',
        'obrigado',
        'obrigada',
        'talvez depois',
        'depois',
        'agora não',
      ];

      it.each(negativeMessages)('should detect "%s" as negative response', (message) => {
        const result = detector.detectIntent(message);
        expect(result.intent).toBe('negative_response');
        expect(result.confidence).toBeGreaterThanOrEqual(0.7);
      });
    });

    describe('new queries', () => {
      const queryMessages = [
        'Me fale sobre amoxicilina',
        'Qual é a indicação do apoquel?',
        'Informações sobre ivermectina',
        'Como funciona a dipirona?',
        'Indicações de tramadol?',
        'Preciso saber sobre metacam',
        'Efeitos colaterais da prednisolona?',
        'Dosagem de cefalexina?',
      ];

      it.each(queryMessages)('should detect "%s" as new query', (message) => {
        const result = detector.detectIntent(message);
        expect(result.intent).toBe('new_query');
        expect(result.confidence).toBeGreaterThanOrEqual(0.5);
      });
    });

    describe('ambiguous messages', () => {
      const ambiguousMessages = [
        'talvez',
        'não tenho certeza',
        'hmm',
        'deixa eu pensar',
      ];

      it.each(ambiguousMessages)('should detect "%s" as ambiguous', (message) => {
        const result = detector.detectIntent(message);
        expect(result.intent).toBe('ambiguous');
      });
    });
  });

  describe('extractMedicationName', () => {
    it('should extract medication name from "Me fale sobre X"', () => {
      const name = detector.extractMedicationName('Me fale sobre amoxicilina');
      expect(name?.toLowerCase()).toContain('amoxicilina');
    });

    it('should extract medication name from "Informações sobre X"', () => {
      const name = detector.extractMedicationName('Informações sobre apoquel');
      expect(name?.toLowerCase()).toContain('apoquel');
    });

    it('should extract medication name from simple term', () => {
      const name = detector.extractMedicationName('ivermectina');
      expect(name?.toLowerCase()).toBe('ivermectina');
    });

    it('should extract medication name with dosage', () => {
      const name = detector.extractMedicationName('amoxicilina 500 mg');
      expect(name).toBeDefined();
    });

    it('should return clean term when no pattern matches', () => {
      const name = detector.extractMedicationName('dipirona?');
      expect(name).toBe('dipirona');
    });
  });

  describe('isPositiveConfirmation', () => {
    it('should return true for positive messages', () => {
      expect(detector.isPositiveConfirmation('sim')).toBe(true);
      expect(detector.isPositiveConfirmation('quero')).toBe(true);
      expect(detector.isPositiveConfirmation('pode')).toBe(true);
    });

    it('should return false for negative messages', () => {
      expect(detector.isPositiveConfirmation('não')).toBe(false);
      expect(detector.isPositiveConfirmation('obrigado')).toBe(false);
    });

    it('should return false for ambiguous messages', () => {
      expect(detector.isPositiveConfirmation('talvez')).toBe(false);
    });
  });

  describe('isNegativeResponse', () => {
    it('should return true for negative messages', () => {
      expect(detector.isNegativeResponse('não')).toBe(true);
      expect(detector.isNegativeResponse('obrigado')).toBe(true);
      expect(detector.isNegativeResponse('agora não')).toBe(true);
    });

    it('should return false for positive messages', () => {
      expect(detector.isNegativeResponse('sim')).toBe(false);
      expect(detector.isNegativeResponse('quero')).toBe(false);
    });
  });
});
