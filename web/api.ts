interface ApiErrorResponse {
  error?: string;
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...init?.headers,
      },
    });
  } catch {
    throw new Error(
      'Could not load the data. Your Access session may have expired, or the network is down. Reload the page.',
    );
  }

  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status === 403) {
    throw new Error('Your Access session expired. Reload the page to sign in again.');
  }

  if (!response.ok) {
    const message = (body as ApiErrorResponse | null)?.error;
    throw new Error(message || `Something went wrong (error ${response.status}). Reload the page to try again.`);
  }

  if (!body) {
    throw new Error('Report unavailable. Reload the page to check your session.');
  }

  return body as T;
}
