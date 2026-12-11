export type UserRole = 'learner' | 'admin';

export type CurrentUser = {
  name?: string;
  id: number;
  email: string;
  role: UserRole;
};

export type LoginPayload = {
  email: string;
  password: string;
  /** ログイン状態を保持する（30日）。省くと8時間 */
  remember?: boolean;
};
