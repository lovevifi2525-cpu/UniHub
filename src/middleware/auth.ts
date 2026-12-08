import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  AuthDomainError,
  getOrCreateProfileWithRoles,
  type RoleCode,
} from '../db/helpers.ts';

export interface AuthUserContext {
  decoded: DecodedIdToken;
  profile: Awaited<ReturnType<typeof getOrCreateProfileWithRoles>>['profile'];
  roles: RoleCode[];
  roleDetails: Awaited<ReturnType<typeof getOrCreateProfileWithRoles>>['roleDetails'];
}

export interface AuthRequest extends Request {
  auth?: AuthUserContext;
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const ctx = await getOrCreateProfileWithRoles(decoded);
    if (ctx.profile.isActive) {
      req.auth = { decoded, ...ctx };
    }
  } catch {
    // Guest fallback when token is missing/expired on public routes
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const ctx = await getOrCreateProfileWithRoles(decoded);
    if (!ctx.profile.isActive) {
      return res.status(403).json({ error: 'บัญชีผู้ใช้นี้ถูกระงับการใช้งานชั่วคราว' });
    }
    req.auth = { decoded, ...ctx };
    next();
  } catch (error) {
    if (error instanceof AuthDomainError) {
      return res.status(403).json({ error: error.message });
    }
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง' });
  }
};

export const requireRole = (allowed: RoleCode[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' });
    }
    const hasRole = req.auth.roles.some((r) => allowed.includes(r));
    if (!hasRole) {
      return res.status(403).json({
        error: 'คุณไม่มีสิทธิ์เข้าถึงฟังก์ชันนี้ตามบทบาทผู้ใช้งาน (RBAC)',
      });
    }
    next();
  };
};
