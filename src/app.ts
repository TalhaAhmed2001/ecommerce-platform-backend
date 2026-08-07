import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { authRoutes } from './modules/auth/auth.routes.js';
import { adminCatalogRoutes, catalogRoutes } from './modules/catalog/catalog.routes.js';
import {
  adminInventoryRoutes,
  inventoryRoutes
} from './modules/inventory/inventory.routes.js';
import { ordersRoutes } from './modules/orders/orders.routes.js';
import { paymentsRoutes } from './modules/payments/payments.routes.js';
import { env } from './shared/config/env.js';
import { errorHandler } from './shared/errors/errorHandler.js';

export const app = express();

app.set('trust proxy', 1);
app.use(cors({ credentials: true, origin: env.FRONTEND_ORIGIN }));
app.use(express.json());
app.use(cookieParser());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', catalogRoutes);
app.use('/api/admin/products', adminCatalogRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/admin/inventory', adminInventoryRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use(errorHandler);
