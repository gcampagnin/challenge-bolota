import { Router } from 'express';
import { z } from 'zod';
import { AuthService } from '../modules/auth/auth-service';
import { InventoryGateway, InventorySnapshotInfo } from '../modules/integrations/inventory/types';
import { authenticateRequest } from '../middlewares/authenticate-request';
import { requireRole } from '../middlewares/require-role';
import { HttpError } from '../errors/http-error';
import crypto from 'crypto';

const inventoryQuerySchema = z.object({
  name: z.string().optional(),
  availableOnly: z.enum(['true', 'false']).optional().transform((val) => val === 'true'),
});

interface InventoryRouterDependencies {
  authService: AuthService;
  inventoryGateway: InventoryGateway;
}

export const createInventoryRouter = ({
  authService,
  inventoryGateway,
}: InventoryRouterDependencies): Router => {
  const router = Router();

  // GET /api/v1/inventory - List inventory items (internal role only)
  router.get(
    '/',
    authenticateRequest(authService),
    requireRole('internal'),
    async (req, res, next) => {
      try {
        const parseResult = inventoryQuerySchema.safeParse(req.query);

        if (!parseResult.success) {
          throw new HttpError(400, 'Invalid query parameters', {
            issues: parseResult.error.flatten(),
          });
        }

        const { name, availableOnly } = parseResult.data;
        const ctx = {
          requestId: crypto.randomUUID(),
          userId: req.user?.id,
        };

        let items;

        if (name) {
          // Search by name
          items = await inventoryGateway.listSimilar(ctx, name);
        } else {
          // List all
          items = await inventoryGateway.listAll(ctx);
        }

        // Filter by availability if requested
        if (availableOnly) {
          items = items.filter((item) => item.stock > 0);
        }

        const snapshotInfo = inventoryGateway.getSnapshotInfo();

        res.json({
          items,
          meta: {
            totalCount: items.length,
            lastUpdated: snapshotInfo.loadedAt,
            filters: {
              name: name ?? null,
              availableOnly: availableOnly ?? false,
            },
          },
        });
      } catch (error) {
        next(error);
      }
    }
  );

  // GET /api/v1/inventory/snapshot - Get snapshot info (internal role only)
  router.get(
    '/snapshot',
    authenticateRequest(authService),
    requireRole('internal'),
    (_req, res) => {
      const snapshotInfo: InventorySnapshotInfo = inventoryGateway.getSnapshotInfo();
      res.json(snapshotInfo);
    }
  );

  // POST /api/v1/inventory/reload - Force reload (internal role only)
  router.post(
    '/reload',
    authenticateRequest(authService),
    requireRole('internal'),
    async (req, res, next) => {
      try {
        console.log('Inventory reload requested', {
          userId: req.user?.id,
          username: req.user?.username,
        });

        await inventoryGateway.reload();

        const snapshotInfo = inventoryGateway.getSnapshotInfo();

        res.json({
          success: true,
          message: 'Inventory reloaded successfully',
          snapshot: snapshotInfo,
        });
      } catch (error) {
        next(error);
      }
    }
  );

  // GET /api/v1/inventory/search/:name - Public search endpoint (all authenticated users)
  router.get(
    '/search/:name',
    authenticateRequest(authService),
    async (req, res, next) => {
      try {
        const { name } = req.params;

        if (!name || name.trim().length === 0) {
          throw new HttpError(400, 'Search term is required');
        }

        const ctx = {
          requestId: crypto.randomUUID(),
          userId: req.user?.id,
        };

        const match = await inventoryGateway.findByName(ctx, name);

        if (!match) {
          res.json({
            found: false,
            message: `Produto "${name}" não encontrado no estoque.`,
            alternatives: await inventoryGateway.listSimilar(ctx, name),
          });
          return;
        }

        if (match.stock === 0) {
          res.json({
            found: true,
            available: false,
            message: `Produto "${match.name}" encontrado, porém indisponível no momento.`,
            product: match,
          });
          return;
        }

        res.json({
          found: true,
          available: true,
          product: match,
          message: 'Uso somente com prescrição veterinária.',
        });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
};
