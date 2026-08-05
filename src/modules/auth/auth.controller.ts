import type { CookieOptions, RequestHandler } from 'express';
import { env } from '../../shared/config/env.js';
import { AppError } from '../../shared/errors/AppError.js';
import { parseDurationMs } from '../../shared/security/tokens.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import type { AuthCredentialsInput } from './auth.validation.js';
import * as authService from './auth.service.js';

const cookieOptions = (maxAge: number): CookieOptions => ({
  httpOnly: true,
  sameSite: env.COOKIE_SAME_SITE,
  secure: env.COOKIE_SECURE,
  path: '/',
  maxAge
});

const setAuthCookies = (res: Parameters<RequestHandler>[1], tokens: {
  accessToken: string;
  refreshToken: string;
}): void => {
  res.cookie('accessToken', tokens.accessToken, cookieOptions(parseDurationMs(env.ACCESS_TOKEN_EXPIRES_IN)));
  res.cookie('refreshToken', tokens.refreshToken, cookieOptions(parseDurationMs(env.REFRESH_TOKEN_EXPIRES_IN)));
};

const clearAuthCookies = (res: Parameters<RequestHandler>[1]): void => {
  res.clearCookie('accessToken', cookieOptions(0));
  res.clearCookie('refreshToken', cookieOptions(0));
};

export const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body as AuthCredentialsInput);
  setAuthCookies(res, result);
  res.status(201).json({ user: result.user });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body as AuthCredentialsInput);
  setAuthCookies(res, result);
  res.status(200).json({ user: result.user });
});

export const refresh = asyncHandler(async (req, res) => {
  const refreshToken = req.cookies?.refreshToken;
  if (typeof refreshToken !== 'string') {
    throw new AppError('Refresh token required', 401);
  }

  const result = await authService.refresh(refreshToken);
  setAuthCookies(res, result);
  res.status(200).json({ user: result.user });
});

export const logout = asyncHandler(async (req, res) => {
  const refreshToken = typeof req.cookies?.refreshToken === 'string' ? req.cookies.refreshToken : undefined;
  await authService.logout(refreshToken);
  clearAuthCookies(res);
  res.status(200).json({ success: true });
});

export const me = asyncHandler(async (req, res) => {
  if (!req.user) {
    throw new AppError('Authentication required', 401);
  }

  const user = await authService.getCurrentUser(req.user.id, req.user.role);
  res.status(200).json({ user });
});
