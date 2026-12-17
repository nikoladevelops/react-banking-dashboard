import type {
  AccountStatus,
  AccountType,
  Currency,
  TransactionStatus,
} from "./enums";

/** Every API response has this envelope. */
export interface ApiResponse<T = null> {
  success: boolean;
  data?: T;
  meta?: PageMeta;
  errorCode?: string;
  details?: { path: string; errorKey: string }[];
  requestId?: string;
}

export interface PageMeta {
  limit: number;
  offset: number;
  total: number;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export type Role = "user" | "admin";

/** What /auth/me, /auth/login and /auth/register return. */
export interface SessionUser {
  id: string;
  username: string;
  role: Role;
}

export interface UserProfile extends SessionUser {
  isBlocked: boolean;
  /** e.g. "••••••1234": the full EGN never leaves the server. */
  egnMasked: string;
  identityDocMasked?: string;
  fullNameCyrillic: string;
  fullNameLatin: string;
  email: string;
  phone: string;
  address: string;
  lockedUntil?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Account {
  id: string;
  accountNumber: string;
  name: string;
  type: AccountType;
  currency: Currency;
  /** In cents. */
  balance: number;
  status: AccountStatus;
  owner: string;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type TransactionDirection = "incoming" | "outgoing" | "internal";

export interface Transaction {
  id: string;
  type: "transfer" | "deposit";
  fromAccountNumber?: string;
  toAccountNumber: string;
  title: string;
  description?: string;
  /** In cents, always positive: `direction` gives the sign. */
  amount: number;
  currency: Currency;
  status: TransactionStatus;
  direction?: TransactionDirection;
  transactionDate: string;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  /** Admin views only. */
  executedBy?: string;
  fromOwner?: string;
  toOwner?: string;
  reviewedBy?: string;
}

export interface AdminStats {
  users: { total: number; blocked: number; admins: number };
  accounts: { active: number; frozen: number; closed: number };
  pendingTransfers: number;
  balancesByCurrency: { currency: Currency; total: number; accounts: number }[];
}

export interface AuditEntry {
  id: string;
  actor: string;
  actorUsername: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ReconciliationReport {
  checkedAccounts: number;
  mismatches: {
    accountId: string;
    accountNumber: string;
    currency: Currency;
    balance: number;
    expected: number;
    difference: number;
  }[];
  checkedAt: string;
}

export interface PublicConfig {
  largeTransferThresholdCents: number;
  maxAccountsPerUser: number;
  currencies: Currency[];
}
