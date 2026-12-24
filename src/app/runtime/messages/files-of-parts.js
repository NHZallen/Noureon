// The files of a message as the message box holds them, to be put there again (those whose bytes are on this page).

export const filesOfParts = (parts) => (parts || []).filter((part) => typeof part?.inlineData?.data === 'string' && part.inlineData.data).map(({ inlineData }) => {
  const type = inlineData.mimeType || 'application/octet-stream';
  return { id: crypto.randomUUID(), name: inlineData.name || 'attachment', type, originalType: type, size: inlineData.size || 0, base64: `data:${type};base64,${inlineData.data}`, ...(inlineData.targetedEdit ? { targetedEdit: inlineData.targetedEdit } : {}) };
});
