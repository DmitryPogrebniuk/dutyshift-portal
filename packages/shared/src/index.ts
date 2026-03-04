export enum UserRole {
  SUPERADMIN = 'SUPERADMIN',
  ADMIN = 'ADMIN',
  DUTY = 'DUTY',
}

export enum ScheduleStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  REJECTED = 'REJECTED',
}

export enum NotificationType {
  EMAIL = 'EMAIL',
  TELEGRAM = 'TELEGRAM',
}

export enum AuditLevel {
  INFO = 'INFO',
  WARNING = 'WARNING',
  ERROR = 'ERROR',
  CRITICAL = 'CRITICAL',
}

export enum AuditCategory {
  AUTH = 'AUTH',
  USERS = 'USERS',
  SCHEDULE = 'SCHEDULE',
  CALLS = 'CALLS',
  TELEGRAM = 'TELEGRAM',
  EMAIL = 'EMAIL',
  SYSTEM = 'SYSTEM',
  API = 'API',
}

export enum DutyAvailabilityStatus {
  AVAILABLE = 'AVAILABLE',
  BUSY = 'BUSY',
  TEMPORARILY_UNAVAILABLE = 'TEMPORARILY_UNAVAILABLE',
}

export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  firstName: string;
  lastName: string;
  middleName: string;
  position: string;
  phone: string;
  role: UserRole;
  color: string;
  isActive: boolean;
  availabilityStatus: DutyAvailabilityStatus;
  telegramId?: string | null;
  createdAt: string;
}

export interface ScheduleEntryDto {
  id: string;
  userId: string;
  user: UserDto;
  date: string;
  isPrimary: boolean;
  status: ScheduleStatus;
  confirmedAt?: string | null;
  notes?: string | null;
}

export interface BlockedDateDto {
  id: string;
  userId: string;
  date: string;
  reason: string;
  approvedAt?: string | null;
  isApproved: boolean;
}

export interface CallLogDto {
  id: string;
  callingParty: string;
  calledParty: string;
  routedTo?: string | null;
  routedUserId?: string | null;
  isFallback: boolean;
  timestamp: string;
  responseTimeMs?: number | null;
}

export interface AuditLogDto {
  id: string;
  level: AuditLevel;
  category: AuditCategory;
  event: string;
  userId?: string | null;
  userFullName?: string | null;
  ip?: string | null;
  description: string;
  details?: Record<string, unknown> | null;
  createdAt: string;
}

export interface DashboardDto {
  todayDuty?: UserDto | null;
  todayBackup?: UserDto | null;
  callsToday: number;
  callsThisWeek: number;
  integrationStatus: {
    cucm: boolean;
    telegram: boolean;
    email: boolean;
  };
  recentEvents: AuditLogDto[];
  upcomingSchedule: ScheduleEntryDto[];
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiResponse<T = void> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: string[];
}
