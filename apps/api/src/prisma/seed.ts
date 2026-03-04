import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const existingSuperAdmin = await prisma.user.findFirst({
    where: { role: UserRole.SUPERADMIN },
  });

  if (!existingSuperAdmin) {
    const passwordHash = await bcrypt.hash('Admin123!', 12);
    await prisma.user.create({
      data: {
        email: 'admin@dutyshift.local',
        passwordHash,
        firstName: 'Системний',
        lastName: 'Адміністратор',
        middleName: '',
        fullName: 'Адміністратор Системний',
        position: 'Суперадміністратор',
        phone: '+380000000000',
        role: UserRole.SUPERADMIN,
        color: '#004990',
        isActive: true,
      },
    });
    console.log('✅ Superadmin created: admin@dutyshift.local / Admin123!');
  } else {
    console.log('ℹ️  Superadmin already exists');
  }

  // Default system config — upsert with empty update means existing values are never overwritten
  const defaults: Record<string, string> = {
    'escalation.telegram_delay_minutes': '3',
    'escalation.backup_delay_minutes': '5',
    'escalation.admin_delay_minutes': '10',
    'backup.retention_daily': '30',
    'backup.retention_weekly': '12',
    'backup.retention_monthly': '12',
    'backup.schedule': '0 3 * * *',
    'morning_notification.time': '07:00',
    'schedule.warning_threshold_percent': '30',
    // SMTP seeded from env so UI is pre-populated on fresh deploy
    'smtp.host': process.env.SMTP_HOST || '',
    'smtp.port': process.env.SMTP_PORT || '587',
    'smtp.user': process.env.SMTP_USER || '',
    'smtp.pass': process.env.SMTP_PASS || '',
    'smtp.from': process.env.SMTP_FROM || 'DutyShift Portal <noreply@dutyshift.local>',
    'smtp.secure': process.env.SMTP_SECURE || 'false',
    // Telegram seeded from env
    'telegram.bot_token': process.env.TELEGRAM_BOT_TOKEN || '',
    'telegram.group_chat_id': process.env.TELEGRAM_GROUP_CHAT_ID || '',
    // CUCM seeded from env
    'cucm.api_key': process.env.CUCM_API_KEY || '',
    'cucm.allowed_ips': process.env.CUCM_ALLOWED_IPS || '',
    'cucm.fallback_number': process.env.CUCM_FALLBACK_NUMBER || '',
  };

  for (const [key, value] of Object.entries(defaults)) {
    await prisma.systemConfig.upsert({
      where: { key },
      update: {},
      create: { key, value },
    });
  }
  console.log('✅ Default system config seeded');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
