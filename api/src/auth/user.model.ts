export type Role = 'customer' | 'admin';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: Role;
  email_verified_at: Date | null;
  blocked_at: Date | null;
  failed_logins: number;
  locked_until: Date | null;
  totp_secret_enc: string | null;
  totp_last_step: string | null; // bigint chega como texto
  totp_failures: number;
  favorite_club_id: string | null;
  created_at: Date;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
  favoriteClubId: string | null;
  createdAt: string;
}

export const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  emailVerified: u.email_verified_at !== null,
  favoriteClubId: u.favorite_club_id ?? null,
  createdAt: u.created_at.toISOString(),
});
