export interface OtpRecord {
  code: string;
  expiresAt: number;
}

declare global {
  var wattRoomOtpStore: Map<string, OtpRecord> | undefined;
}

export function getOtpStore() {
  if (!globalThis.wattRoomOtpStore) {
    globalThis.wattRoomOtpStore = new Map<string, OtpRecord>();
  }
  return globalThis.wattRoomOtpStore;
}
