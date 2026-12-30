function collectGeneratedImages(value, output = []) {
  if (!value || typeof value !== 'object') return output;
  if (value.generatedImage?.id) output.push(value.generatedImage);
  for (const child of Object.values(value)) collectGeneratedImages(child, output);
  return output;
}

const keyFor = (username, id) => `generatedImage:${username}:${id}`;

/** Whether some generated image in `value` is kept under a key that is not this user's: nothing else is ever changed by the repair. */
export function hasForeignImageKey(value, username) {
  return collectGeneratedImages(value).some((descriptor) => descriptor.storageKey !== keyFor(username, descriptor.id));
}

export async function repairGeneratedImageStorageKeys({ value, storage, username } = {}) {
  if (!value || !storage || !username) return false;
  let changed = false;
  for (const descriptor of collectGeneratedImages(value)) {
    const expectedKey = keyFor(username, descriptor.id);
    if (descriptor.storageKey === expectedKey) continue;
    let blob = await storage.getItem(expectedKey);
    if (blob == null && descriptor.storageKey) {
      blob = await storage.getItem(descriptor.storageKey);
      if (blob != null) await storage.setItem(expectedKey, blob);
    }
    if (blob != null) {
      descriptor.storageKey = expectedKey;
      changed = true;
    }
  }
  return changed;
}
