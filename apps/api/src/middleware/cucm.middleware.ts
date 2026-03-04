import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/prisma';
import { createAuditLog } from './audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';

export const cucmIpWhitelist = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const clientIp = req.ip || req.socket.remoteAddress || '';
  const cleanIp = clientIp.replace('::ffff:', '');

  // Read allowed IPs from DB (SystemConfig key: cucm.allowed_ips)
  const configRow = await prisma.systemConfig.findUnique({ where: { key: 'cucm.allowed_ips' } });
  const rawIps = configRow?.value || '';
  const allowedIps = rawIps.split(',').map(ip => ip.trim()).filter(Boolean);

  if (allowedIps.length > 0 && !allowedIps.includes(cleanIp)) {
    await createAuditLog({
      level: AuditLevel.WARNING,
      category: AuditCategory.CALLS,
      event: 'CURRI_UNAUTHORIZED_IP',
      ip: cleanIp,
      description: `CURRI запит з недозволеного IP: ${cleanIp}. Дозволені: ${allowedIps.join(', ')}`,
    });
    res.status(403).send('Forbidden');
    return;
  }

  next();
};
