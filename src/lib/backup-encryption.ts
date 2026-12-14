import { Encrypter, Decrypter } from "age-encryption";

/** age v1: scrypt (log N=18), random salt/file key, STREAM ChaCha20-Poly1305. */
export async function encryptBackupStream(input: ReadableStream<Uint8Array>, password: string) {
  if (password.length < 12 || password.length > 1024) throw new Error("Use a backup password of 12–1024 characters");
  const age = new Encrypter(); age.setPassphrase(password);
  return age.encrypt(input);
}
export async function decryptBackupStream(input: ReadableStream<Uint8Array>, password: string) {
  const age = new Decrypter(); age.addPassphrase(password);
  return age.decrypt(input);
}

export function iterableBackupStream(iterable: AsyncIterable<Uint8Array>): ReadableStream<Uint8Array> {
  const iterator = iterable[Symbol.asyncIterator]();
  return new ReadableStream({
    async pull(controller) { try { const result = await iterator.next(); if (result.done) controller.close(); else controller.enqueue(result.value); } catch (error) { controller.error(error); await iterator.return?.(); } },
    async cancel() { await iterator.return?.(); },
  });
}
