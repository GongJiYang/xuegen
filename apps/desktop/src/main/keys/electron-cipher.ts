import { safeStorage } from "electron";
import type { KeyCipher } from "./key-store.js";

export const electronCipher: KeyCipher = {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: (plain) => safeStorage.encryptString(plain),
  decrypt: (data) => safeStorage.decryptString(data),
};
