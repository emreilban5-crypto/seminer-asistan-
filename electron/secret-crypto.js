'use strict';
// Electron safeStorage → çekirdeğin beklediği {isAvailable, encrypt, decrypt} arayüzü.
// Linux’ta anahtar halkası yoksa safeStorage düz metne eş değer ("basic_text") kullanır; bu durumda
// şifreleme sayılmaz ve çekirdek anahtarı yalnızca 0600 izinli dosyada tutup arayüzde uyarı gösterir.
function makeSecretCrypto(safeStorage, platform) {
  const plat = platform || process.platform;
  const usable = () => {
    try {
      if (!safeStorage || !safeStorage.isEncryptionAvailable()) return false;
      if (plat === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function') {
        const b = safeStorage.getSelectedStorageBackend();
        if (b === 'basic_text' || b === 'unknown') return false;
      }
      return true;
    } catch (e) { return false; }
  };
  return {
    isAvailable: usable,
    encrypt: (s) => safeStorage.encryptString(String(s)).toString('base64'),
    decrypt: (b64) => safeStorage.decryptString(Buffer.from(String(b64), 'base64')),
  };
}
module.exports = { makeSecretCrypto };
