import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendTransactionalEmail } from './email.server'

describe('sendTransactionalEmail', () => {
  const originalEnv = { ...process.env }
  const message = {
    to: 'tester@example.com',
    subject: 'Reset password',
    html: '<p>Reset</p>',
    text: 'Reset',
  }

  beforeEach(() => {
    delete process.env.EMAIL_PROVIDER
    delete process.env.RESEND_API_KEY
    delete process.env.CLOUDFLARE_ACCOUNT_ID
    delete process.env.CLOUDFLARE_EMAIL_API_TOKEN
    process.env.EMAIL_FROM = 'MotionSlides <auth@motionslides.app>'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.restoreAllMocks()
  })

  it('fails clearly when no provider is configured', async () => {
    await expect(sendTransactionalEmail(message)).rejects.toThrow('No transactional email provider is configured.')
  })

  it('sends through Cloudflare Email Service and checks its result', async () => {
    process.env.EMAIL_PROVIDER = 'cloudflare'
    process.env.CLOUDFLARE_ACCOUNT_ID = 'account-123'
    process.env.CLOUDFLARE_EMAIL_API_TOKEN = 'email-token'
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      result: { message_id: 'message-123', permanent_bounces: [], suppressed_recipients: [] },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    await expect(sendTransactionalEmail(message, { fetchImpl })).resolves.toEqual({
      provider: 'cloudflare',
      messageId: 'message-123',
    })
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.cloudflare.com/client/v4/accounts/account-123/email/sending/send',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer email-token',
          'Content-Type': 'application/json',
        },
      }),
    )
  })

  it('surfaces Resend HTTP failures instead of reporting a false success', async () => {
    process.env.EMAIL_PROVIDER = 'resend'
    process.env.RESEND_API_KEY = 'bad-key'
    const fetchImpl = vi.fn().mockResolvedValue(new Response('sender domain is not verified', { status: 403 }))

    await expect(sendTransactionalEmail(message, { fetchImpl })).rejects.toThrow(
      'Resend rejected the message: sender domain is not verified',
    )
  })
})
