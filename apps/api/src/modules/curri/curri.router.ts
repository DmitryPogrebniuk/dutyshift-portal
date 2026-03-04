import { Router, Request, Response } from 'express';
import { cucmIpWhitelist } from '../../middleware/cucm.middleware';
import { prisma } from '../../config/prisma';
import { telegramService } from '../notifications/telegram.service';
import { emailService } from '../notifications/email.service';
import { createAuditLog } from '../../middleware/audit.middleware';
import { AuditCategory, AuditLevel } from '@prisma/client';
import { format } from 'date-fns';
import { emitCurriEvent } from './curri-events';

const router = Router();

// Strip +38 prefix — Cisco CUCM does not accept international format
function normalizeCucmNumber(phone: string): string {
  if (!phone) return phone;
  return phone.replace(/^\+38/, '');
}

async function getFallbackNumber(): Promise<string> {
  const row = await prisma.systemConfig.findUnique({ where: { key: 'cucm.fallback_number' } });
  return row?.value || '';
}

// Parse Cisco XACML request format:
// <Attribute AttributeId="urn:Cisco:uc:1.0:callingnumber" ...><AttributeValue>3210210</AttributeValue>
function parseXacmlAttr(xml: string, attrId: string): string {
  const idx = xml.indexOf(attrId);
  if (idx === -1) return '';
  const after = xml.slice(idx);
  const m = after.match(/<AttributeValue>([^<]*)<\/AttributeValue>/i);
  return m?.[1]?.trim() || '';
}

// Build proper CURRI XACML response with CIXML Divert obligation
// Per Cisco CURRI Developer Guide: CIXML inside attributevalue must be HTML-escaped
// callingNumber — number shown on destination phone (duty officer sees this as caller ID)
function buildCurriResponse(routedTo: string, callingNumber = '7000', decision: 'Permit' | 'Deny' = 'Permit'): string {
  // CIXML directive — Divert call to target number, show 7000 as calling party
  // Per Cisco sample code: element names are lowercase, attribute is "ver" not "version",
  // destination tag is <destination> not <targetdestination>
  const cixml = `<cixml ver="1.0"><divert><destination>${routedTo}</destination><callingnumber>${callingNumber}</callingnumber></divert><reason>dutyshift</reason></cixml>`;
  // CIXML must be HTML-escaped inside attributevalue per Cisco docs
  const cixmlEscaped = cixml
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<?xml version="1.0" encoding="UTF-8"?>
<response>
  <result resourceid="CISCO:UC:VoiceOrVideoCall">
    <decision>${decision}</decision>
    <status>
      <statuscode value="urn:oasis:names:tc:xacml:1.0:status:ok"/>
    </status>
    <obligations>
      <obligation fulfillon="Permit" obligationid="urn:cisco:cepm:3.3:xacml:policy-attribute">
        <attributeassignment attributeid="urn:cisco:cepm:3.3:xacml:obligation:cixml">
          <attributevalue datatype="http://www.w3.org/2001/XMLSchema#string">${cixmlEscaped}</attributevalue>
        </attributeassignment>
      </obligation>
    </obligations>
  </result>
</response>`;
}

// Core routing logic — shared between / and /route
async function handleCurriRoute(req: Request, res: Response): Promise<void> {
  const startTime = Date.now();
  const clientIp = (req.ip || req.socket.remoteAddress || '').replace('::ffff:', '');

  // Cisco sends XACML XML; fallback to query/json params
  const rawBody = typeof req.body === 'string' ? req.body : '';
  const callingParty = rawBody
    ? parseXacmlAttr(rawBody, 'callingnumber')
    : ((req.query.callingParty || req.body?.callingParty || '') as string);
  const calledParty = rawBody
    ? parseXacmlAttr(rawBody, 'callednumber')
    : ((req.query.calledParty || req.body?.calledParty || '') as string);
  // transformedcdpn — internal number dialed (e.g. 7000), used as callingNumber in response
  // so the duty officer's phone shows "7000" as caller ID instead of real external number
  const transformedCdpn = rawBody
    ? parseXacmlAttr(rawBody, 'transformedcdpn')
    : '7000';

  try {
    const today    = new Date();
    const dateStr  = format(today, 'yyyy-MM-dd');
    const dateOnly = new Date(dateStr);

    const fallbackRaw = await getFallbackNumber();

    const primary = await prisma.schedule.findFirst({
      where: { date: dateOnly, isPrimary: true },
      include: { user: true },
    });

    let routedToRaw: string;
    let routedUserId: string | null = null;
    let isFallback = false;
    let routedUserName = '';

    if (primary?.user?.isActive && primary.user.availabilityStatus !== 'TEMPORARILY_UNAVAILABLE') {
      routedToRaw    = primary.user.phone ?? fallbackRaw;
      routedUserId   = primary.user.id;
      routedUserName = primary.user.fullName;
    } else {
      const backup = await prisma.schedule.findFirst({
        where: { date: dateOnly, isPrimary: false },
        include: { user: true },
      });
      if (backup?.user?.isActive) {
        routedToRaw    = backup.user.phone ?? fallbackRaw;
        routedUserId   = backup.user.id;
        routedUserName = backup.user.fullName;
        isFallback     = true;
      } else {
        routedToRaw    = fallbackRaw;
        isFallback     = true;
        routedUserName = 'fallback';
      }
    }

    const routedTo = normalizeCucmNumber(routedToRaw);
    const responseTimeMs = Date.now() - startTime;

    await prisma.callLog.create({
      data: {
        callingParty,
        calledParty,
        routedTo,
        routedUserId,
        isFallback,
        responseTimeMs,
        rawRequest: { query: req.query, body: req.body, rawXml: rawBody || undefined },
      },
    });

    if (responseTimeMs > 1000) {
      await createAuditLog({
        level: AuditLevel.WARNING,
        category: AuditCategory.CALLS,
        event: 'CURRI_SLOW_RESPONSE',
        description: `CURRI відповідь зайняла ${responseTimeMs}ms`,
      });
    }

    await createAuditLog({
      level: AuditLevel.INFO,
      category: AuditCategory.CALLS,
      event: 'CURRI_ROUTED',
      userId: routedUserId,
      description: `Дзвінок від ${callingParty} → ${routedTo} (${routedUserName})${isFallback ? ' [fallback]' : ''}`,
    });

    emitCurriEvent({
      timestamp: new Date().toISOString(),
      callingParty,
      calledParty,
      routedTo,
      routedUserName,
      isFallback,
      responseTimeMs,
      clientIp,
      status: 'ok',
    });

    if (primary?.user) {
      setImmediate(async () => {
        try {
          await telegramService.sendCallNotification(callingParty, routedTo, primary.user.fullName);
          await emailService.sendCallNotification(
            primary.user.email,
            primary.user.firstName,
            callingParty,
            new Date().toLocaleString('uk-UA')
          );
        } catch (_err) {}
      });
    }

    const xml = buildCurriResponse(routedTo, transformedCdpn || '7000');
    res.set('Content-Type', 'text/xml');
    res.send(xml);
  } catch (err: unknown) {
    const error = err as Error;
    const responseTimeMs = Date.now() - startTime;

    await createAuditLog({
      level: AuditLevel.ERROR,
      category: AuditCategory.CALLS,
      event: 'CURRI_ERROR',
      description: `Помилка CURRI: ${error.message}`,
      details: { responseTimeMs },
    });

    const fallbackRaw = await getFallbackNumber().catch(() => '');
    const fallback = normalizeCucmNumber(fallbackRaw);

    emitCurriEvent({
      timestamp: new Date().toISOString(),
      callingParty,
      calledParty,
      routedTo: fallback,
      routedUserName: 'ERROR→fallback',
      isFallback: true,
      responseTimeMs,
      clientIp,
      status: 'error',
      error: error.message,
    });

    const xml = buildCurriResponse(fallback, transformedCdpn || '7000');
    res.set('Content-Type', 'text/xml');
    res.send(xml);
  }
}

// HEAD — Cisco CUCM health check (every 20s)
router.head('/', (_req, res) => res.sendStatus(200));
router.head('/route', (_req, res) => res.sendStatus(200));

// Cisco шле POST на /api/curri (без /route) та /api/curri/route — обидва варіанти
router.all('/', cucmIpWhitelist, handleCurriRoute);
router.all('/route', cucmIpWhitelist, handleCurriRoute);

export { router as curriRouter };
