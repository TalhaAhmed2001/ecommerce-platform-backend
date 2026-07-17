import { Router } from 'express';
import { authMiddleware } from '../../shared/middleware/authMiddleware.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import * as authController from './auth.controller.js';
import { authCredentialsSchema } from './auth.validation.js';

export const authRoutes = Router();

authRoutes.post('/register', validateRequest({ body: authCredentialsSchema }), authController.register);
authRoutes.post('/login', validateRequest({ body: authCredentialsSchema }), authController.login);
authRoutes.post('/refresh', authController.refresh);
authRoutes.post('/logout', authController.logout);
authRoutes.get('/me', authMiddleware, authController.me);
