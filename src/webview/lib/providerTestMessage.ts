export interface ProviderTestResult {
  ok: boolean;
  outcome: string;
  modelCount: number;
  reason: string;
}

function appendReason(message: string, reason: string): string {
  const trimmed = reason.trim();
  if (!trimmed) return message;
  return `${message} ${trimmed}${/[.!?]$/.test(trimmed) ? '' : '.'}`;
}

export function describeProviderTest(
  result: ProviderTestResult,
  providerId: string,
  displayName: string,
): string {
  if (result.ok) {
    if (result.outcome === 'SAVED') return 'Saved.';
    return `Connected. ${result.modelCount} ${result.modelCount === 1 ? 'model' : 'models'} found.`;
  }

  if (providerId === 'OLLAMA') {
    switch (result.outcome) {
      case 'REFUSED':
        return 'Connection refused. Start Ollama (ollama serve) and check the host and port.';
      case 'TIMEOUT':
        return 'Ollama did not respond in time. Check the host, port and any firewall or proxy.';
      case 'HTTP_ERROR':
        return 'Got an HTTP error from the Ollama URL. Check the server or proxy.';
      case 'INVALID_BODY':
        return 'This URL did not return an Ollama model list. Check the host, port and proxy.';
      case 'NO_MODELS':
        return 'Ollama is running but has no models. Run ollama pull deepseek-r1:1.5b, then test again.';
      case 'AUTH_REJECTED':
        return 'The Ollama server or proxy rejected the request. Check its access settings.';
      case 'RATE_LIMITED':
        return 'The Ollama server or proxy is rate limiting requests. Try again shortly.';
      default:
        return 'Could not reach Ollama. Check the host, port and network, and make sure Ollama is running.';
    }
  }

  switch (result.outcome) {
    case 'AUTH_REJECTED':
      return appendReason(`${displayName} rejected the key. Check it and try again.`, result.reason);
    case 'RATE_LIMITED':
      return appendReason(`${displayName} is limiting requests. Try again shortly.`, result.reason);
    case 'REFUSED':
      return appendReason(`Could not connect to ${displayName}. Check the address.`, result.reason);
    case 'TIMEOUT':
      return appendReason(`${displayName} did not respond in time. Check your network or proxy.`, result.reason);
    case 'INVALID_BODY':
      return appendReason('This address did not return a model list. Check the address.', result.reason);
    case 'NO_MODELS':
      return appendReason(`${displayName} returned no models.`, result.reason);
    case 'NETWORK_ERROR':
      return appendReason(`Could not reach ${displayName}.`, result.reason);
    case 'HTTP_ERROR':
      return appendReason(`${displayName} returned an error.`, result.reason);
    default:
      return appendReason('The check failed.', result.reason);
  }
}
