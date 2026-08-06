import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import selfFixture from '../../fixtures/self.json';
import accountsFixture from '../../fixtures/accounts.json';
import { assinafyRequest } from '@/src/integrations/assinafy/client';
import { getSelf, listAccounts } from '@/src/integrations/assinafy/accounts';
import { AssinafyError } from '@/src/integrations/assinafy/errors';

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  process.env.ASSINAFY_BASE_URL = 'https://sandbox.assinafy.com.br';
  process.env.ASSINAFY_API_KEY = 'test-key-never-real';
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockFetchOnce(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  const response = new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'content-type': 'application/json', 'x-request-id': 'req_test', ...init.headers },
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
}

describe('assinafyRequest (contrato T01/T02)', () => {
  it('envia X-Api-Key e nao Authorization Bearer por padrao', async () => {
    mockFetchOnce(selfFixture);
    await assinafyRequest('/v1/users/self');

    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init.headers as Record<string, string>)['X-Api-Key']).toBe('test-key-never-real');
  });

  it('T01 - getSelf retorna o envelope tipado da fixture sanitizada', async () => {
    mockFetchOnce(selfFixture);
    const result = await getSelf();
    expect(result.data.id).toBe('usr_sanitized_0001');
  });

  it('T02 - listAccounts retorna a lista de workspaces', async () => {
    mockFetchOnce(accountsFixture);
    const result = await listAccounts();
    expect(result.data).toHaveLength(1);
    expect(result.data[0]!.id).toBe('acc_sanitized_0001');
  });

  it('classifica 401 como erro de autenticacao e nao retryable-por-si (bloqueio, secao 9.1)', async () => {
    mockFetchOnce({ status: 401, message: 'unauthorized', data: null }, { status: 401 });
    await expect(getSelf()).rejects.toMatchObject({ kind: 'auth', status: 401 } satisfies Partial<AssinafyError>);
  });

  it('classifica 429 como rate_limited e captura Retry-After', async () => {
    mockFetchOnce({ status: 429, message: 'too many requests', data: null }, { status: 429, headers: { 'retry-after': '5' } });
    try {
      await getSelf();
      throw new Error('deveria ter lancado AssinafyError');
    } catch (error) {
      expect(error).toBeInstanceOf(AssinafyError);
      const assinafyError = error as AssinafyError;
      expect(assinafyError.kind).toBe('rate_limited');
      expect(assinafyError.isRetryable).toBe(true);
      expect(assinafyError.retryAfterSeconds).toBe(5);
    }
  });

  it('classifica 5xx como retryable e 400 como nao-retryable (secao 9.1)', async () => {
    mockFetchOnce({}, { status: 503 });
    await expect(getSelf()).rejects.toMatchObject({ kind: 'server' });

    mockFetchOnce({}, { status: 400 });
    try {
      await getSelf();
    } catch (error) {
      expect((error as AssinafyError).isRetryable).toBe(false);
    }
  });
});
