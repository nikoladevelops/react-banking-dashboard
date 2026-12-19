export default interface UserResponseDTO {
  id: string;
  username: string;
  role: string;
  isBlocked: boolean;
  /** e.g. "••••••1234": the full EGN never leaves the server. */
  egnMasked: string;
  identityDocMasked?: string;
  fullNameCyrillic: string;
  fullNameLatin: string;
  email: string;
  phone: string;
  address: string;
  lockedUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}
