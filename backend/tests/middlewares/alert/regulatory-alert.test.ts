/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, NextFunction, Response } from 'express';
import {
  regulatoryAlertMiddleware,
  appendAlertToMessage,
  withRegulatoryAlert,
} from '../../../src/middlewares/alert/regulatory-alert';
import { REGULATORY_ALERT } from '../../../src/modules/conversation/types';

describe('regulatoryAlertMiddleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let nextFunction: jest.Mock<NextFunction>;
  let jsonData: any;

  const createMockResponse = (): Partial<Response> => {
    let statusCode = 200;
    jsonData = null;

    const res: Partial<Response> = {
      statusCode,
      status: jest.fn((code: number) => {
        statusCode = code;
        res.statusCode = code;
        return res as Response;
      }),
      json: jest.fn((body: any) => {
        jsonData = body;
        return res as Response;
      }),
    };

    return res;
  };

  beforeEach(() => {
    mockResponse = createMockResponse();
    nextFunction = jest.fn();
  });

  describe('when path requires alert', () => {
    it('should add alert to /api/v1/messages response', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages',
        path: '/api/v1/messages',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalled();

      mockResponse.status!(200);
      mockResponse.json!({ content: 'Test response', type: 'scientific' });

      expect(jsonData.alert).toBe(REGULATORY_ALERT);
      expect(jsonData.content).toBe('Test response');
    });

    it('should add alert to /api/v1/messages/{id}/availability response', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages/123/availability',
        path: '/api/v1/messages/123/availability',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({ availability: { found: true, available: true } });

      expect(jsonData.alert).toBe(REGULATORY_ALERT);
    });

    it('should add alert to /api/v1/inventory/search response', () => {
      mockRequest = {
        method: 'GET',
        url: '/api/v1/inventory/search?name=amoxicilina',
        path: '/api/v1/inventory/search',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({ results: [] });

      expect(jsonData.alert).toBe(REGULATORY_ALERT);
    });

    it('should not override existing alert', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages',
        path: '/api/v1/messages',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({ content: 'Test', alert: 'Custom alert' });

      expect(jsonData.alert).toBe('Custom alert');
    });
  });

  describe('when path does not require alert', () => {
    it('should not add alert to /health response', () => {
      mockRequest = {
        method: 'GET',
        url: '/health',
        path: '/health',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({ status: 'healthy' });

      expect(jsonData.alert).toBeUndefined();
    });

    it('should not add alert to /auth/login response', () => {
      mockRequest = {
        method: 'POST',
        url: '/auth/login',
        path: '/auth/login',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({ token: 'test-token' });

      expect(jsonData.alert).toBeUndefined();
    });

    it('should not add alert to /api/v1/inventory (list) response', () => {
      mockRequest = {
        method: 'GET',
        url: '/api/v1/inventory',
        path: '/api/v1/inventory',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({ items: [] });

      expect(jsonData.alert).toBeUndefined();
    });
  });

  describe('when response is not successful', () => {
    it('should not add alert to error responses', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages',
        path: '/api/v1/messages',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(400);
      mockResponse.json!({ error: 'Invalid request' });

      expect(jsonData.alert).toBeUndefined();
    });

    it('should not add alert to 500 errors', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages',
        path: '/api/v1/messages',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(500);
      mockResponse.json!({ error: 'Internal server error' });

      expect(jsonData.alert).toBeUndefined();
    });
  });

  describe('when body is not an object', () => {
    it('should not modify array responses', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages',
        path: '/api/v1/messages',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!(['item1', 'item2']);

      expect(jsonData).toEqual(['item1', 'item2']);
    });

    it('should not modify null responses', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages',
        path: '/api/v1/messages',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!(null);

      expect(jsonData).toBeNull();
    });
  });

  describe('nested availability responses', () => {
    it('should add alert to responses with nested availability object', () => {
      mockRequest = {
        method: 'POST',
        url: '/api/v1/messages/123/availability',
        path: '/api/v1/messages/123/availability',
      };

      regulatoryAlertMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);
      mockResponse.status!(200);
      mockResponse.json!({
        type: 'availability',
        availability: {
          found: true,
          available: true,
          product: { name: 'Amoxicilina', price: 25.9, stock: 100 },
          message: 'Product available',
        },
      });

      expect(jsonData.alert).toBe(REGULATORY_ALERT);
    });
  });
});

describe('appendAlertToMessage', () => {
  it('should append alert to message', () => {
    const message = 'Product available';
    const result = appendAlertToMessage(message);

    expect(result).toBe(`${message}\n\n${REGULATORY_ALERT}`);
  });

  it('should not duplicate alert if already present', () => {
    const message = `Product available\n\n${REGULATORY_ALERT}`;
    const result = appendAlertToMessage(message);

    expect(result).toBe(message);
    expect(result.match(new RegExp(REGULATORY_ALERT, 'g'))?.length).toBe(1);
  });

  it('should handle empty message', () => {
    const result = appendAlertToMessage('');

    expect(result).toBe(`\n\n${REGULATORY_ALERT}`);
  });
});

describe('withRegulatoryAlert', () => {
  it('should add alert property to object', () => {
    const response = { content: 'Test', articles: [] };
    const result = withRegulatoryAlert(response);

    expect(result.alert).toBe(REGULATORY_ALERT);
    expect(result.content).toBe('Test');
    expect(result.articles).toEqual([]);
  });

  it('should not modify original object', () => {
    const response = { content: 'Test' };
    const result = withRegulatoryAlert(response);

    expect((response as { alert?: string }).alert).toBeUndefined();
    expect(result.alert).toBe(REGULATORY_ALERT);
  });

  it('should work with complex objects', () => {
    const response = {
      type: 'availability',
      availability: {
        found: true,
        available: true,
        product: {
          productId: '1001',
          name: 'Amoxicilina 500mg',
          price: 25.9,
          stock: 150,
        },
      },
    };

    const result = withRegulatoryAlert(response);

    expect(result.alert).toBe(REGULATORY_ALERT);
    expect(result.availability.product.name).toBe('Amoxicilina 500mg');
  });
});
