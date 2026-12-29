import { describe, expect, it, vi } from 'vitest';
import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { createApi, getErrorMessage, setUnauthorizedHandler } from '../src/api/http';

const response = (status: number, data: unknown): AxiosResponse => ({
  status, statusText: '', data, headers: {}, config: { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
});

/** Builds an API client whose requests all return the given status without touching the network. */
function apiReturning(status: number, data: unknown = {}) {
  const api = createApi('/api/test');
  api.defaults.adapter = async (config) => {
    const res = { ...response(status, data), config };
    if (status >= 400) throw new AxiosError(`Request failed with status code ${status}`, undefined, config, null, res);
    return res;
  };
  return api;
}

describe('createApi', () => {
  it('sends credentials and JSON', () => {
    const api = createApi('/api/v1/tables');
    expect(api.defaults.baseURL).toBe('/api/v1/tables');
    expect(api.defaults.withCredentials).toBe(true);
  });

  it('calls the unauthorized handler on 401', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    await expect(apiReturning(401).get('/x')).rejects.toBeInstanceOf(AxiosError);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('does not call the unauthorized handler for other errors', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    await expect(apiReturning(500).get('/x')).rejects.toBeInstanceOf(AxiosError);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('getErrorMessage', () => {
  it('prefers the API error message', () => {
    const err = new AxiosError('Request failed', undefined, undefined, null, response(409, { error: 'A record with this key already exists.' }));
    expect(getErrorMessage(err)).toBe('A record with this key already exists.');
  });

  it('falls back to the Axios message', () => {
    expect(getErrorMessage(new AxiosError('Network Error'))).toBe('Network Error');
  });

  it('uses the message of plain errors', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
  });

  it('has a generic message for anything else', () => {
    expect(getErrorMessage('oops')).toBe('An unexpected error occurred');
  });
});
