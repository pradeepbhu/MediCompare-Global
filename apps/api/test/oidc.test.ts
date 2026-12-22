import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ProviderFlow } from '../src/oidc'

for (const provider of ['apple', 'google'] as const) {
  test(provider + ' confidential configuration, PKCE and state isolation', async () => {
    const key = provider.toUpperCase()
    const redirect = key + '_REDIRECT_URI'
    const env = {
      [key + '_CLIENT_ID']: 'fictional-client',
      [key + '_CLIENT_SECRET']: 'synthetic-private-value',
      [redirect]: 'https://example.test/callback',
    }
    assert.throws(() => ProviderFlow.configured(provider, {}))
    for (const bad of ['http://example.test', 'https://a@b.test', 'https://b.test/#fragment'])
      assert.throws(() => ProviderFlow.configured(provider, { ...env, [redirect]: bad }))
    const first = ProviderFlow.configured(provider, env)
    const second = ProviderFlow.configured(provider, env)
    const target = new URL(first.authorize())
    const params = target.searchParams
    assert.equal(target.hostname, provider === 'apple' ? 'appleid.apple.com' : 'accounts.google.com')
    assert.equal(params.get('code_challenge_method'), 'S256')
    assert.equal(params.get('redirect_uri'), env[redirect])
    assert.ok(!target.href.includes('synthetic-private-value'))
    for (const field of ['state', 'nonce', 'code_challenge']) {
      assert.ok(params.get(field))
      assert.notEqual(params.get(field), new URL(second.authorize()).searchParams.get(field))
    }
    await assert.rejects(first.callback(second.state, 'unused'))
    await assert.rejects(first.callback(first.state, ''))
    await assert.rejects(first.callback(first.state, 'replay'))
  })
}
