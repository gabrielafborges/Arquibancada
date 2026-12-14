export type Role = 'customer' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
  favoriteClubId: string | null;
  createdAt: string;
}

export interface MeResponse {
  user: User | null;
  twoFactorPending?: boolean;
}

export type LoginResponse = { user: User } | { twoFactorRequired: true };

export interface MessageResponse {
  message: string;
}
