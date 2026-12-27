import type { User } from "@antelopejs/interface-dms/auth/db";

export interface AuthResponse {
  token_type: string;
  access_token: string;
  expires_in: number;
  refresh_token: string;
  user?: Partial<User>;
  /**
   * Marks the device as one that signed in to the account, on an answer that
   * ends a sign-in. The client sends it back in `device_tokens` at the next.
   */
  device_token?: string;
}

/** The answer of a password reset: the device proved it reads the account's mail. */
export interface PasswordResetResponse {
  device_token: string;
}

export interface TwoFactorRequiredResponse {
  requires_2fa: true;
  two_factor_token: string;
  methods: string[];
  /**
   * Name of the provider the answer links to the account, when the challenge
   * asks for that and not for a second factor.
   */
  link_provider?: string;
}

export interface TenantAssignmentRequiredResponse {
  requires_tenant_assignment: true;
  tenant_assignment_token: string;
  user: Partial<User>;
}
