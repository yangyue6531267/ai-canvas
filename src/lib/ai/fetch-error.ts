export function wrapFetchError(error: unknown, endpoint: string, action: string): Error {
  if (!(error instanceof Error)) {
    return new Error(`${action}：${endpoint}`);
  }

  const cause = (error as Error & { cause?: { code?: string; message?: string } }).cause;
  const causeCode = typeof cause?.code === 'string' ? cause.code.trim() : '';
  const causeMessage = typeof cause?.message === 'string' ? cause.message.trim() : '';
  const normalizedMessage = (error.message || '').trim();

  if (!normalizedMessage) {
    return new Error(`${action}：${endpoint}`);
  }

  if (!/fetch failed|network|econn|enotfound|timed out|timeout/i.test(normalizedMessage) && !causeCode && !causeMessage) {
    return error;
  }

  const details = [
    `${action}：${endpoint}`,
    normalizedMessage,
    causeCode,
    causeMessage && causeMessage !== normalizedMessage ? causeMessage : '',
  ].filter(Boolean);

  return new Error(details.join(' | '));
}
