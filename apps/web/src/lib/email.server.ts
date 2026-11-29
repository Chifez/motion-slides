export type TransactionalEmailProvider = 'cloudflare' | 'resend'

interface TransactionalEmail {
  to: string
  subject: string
  html: string
  text: string
}

interface SendTransactionalEmailOptions {
  fetchImpl?: typeof fetch
}

interface EmailDeliveryResult {
  provider: TransactionalEmailProvider
  messageId: string | null
}

function configuredProvider(): TransactionalEmailProvider {
  const requested = process.env.EMAIL_PROVIDER?.trim().toLowerCase()
  if (requested && requested !== 'cloudflare' && requested !== 'resend') {
    throw new Error(`Unsupported EMAIL_PROVIDER: ${requested}`)
  }
  if (requested === 'cloudflare' || requested === 'resend') return requested

  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_EMAIL_API_TOKEN) {
    return 'cloudflare'
  }
  if (process.env.RESEND_API_KEY) return 'resend'

  throw new Error('No transactional email provider is configured.')
}

function parseSender(raw = process.env.EMAIL_FROM || 'MotionSlides <auth@motionslides.app>') {
  const named = raw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/)
  if (!named) return { address: raw.trim(), name: undefined }
  return {
    address: named[2].trim(),
    name: named[1].trim() || undefined,
  }
}

async function responseError(response: Response): Promise<string> {
  const body = await response.text()
  return body.slice(0, 500) || `${response.status} ${response.statusText}`
}

export async function sendTransactionalEmail(
  email: TransactionalEmail,
  options: SendTransactionalEmailOptions = {},
): Promise<EmailDeliveryResult> {
  const provider = configuredProvider()
  const fetchImpl = options.fetchImpl ?? fetch
  const sender = parseSender()

  if (provider === 'cloudflare') {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
    const apiToken = process.env.CLOUDFLARE_EMAIL_API_TOKEN?.trim()
    if (!accountId || !apiToken) {
      throw new Error('Cloudflare Email Service requires CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_EMAIL_API_TOKEN.')
    }

    const response = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/email/sending/send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: sender.name ? { address: sender.address, name: sender.name } : sender.address,
          to: [email.to],
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
      },
    )

    if (!response.ok) {
      throw new Error(`Cloudflare Email Service rejected the message: ${await responseError(response)}`)
    }
    const body = await response.json() as {
      success?: boolean
      result?: { message_id?: string; permanent_bounces?: string[]; suppressed_recipients?: string[] }
      errors?: Array<{ message?: string }>
    }
    if (!body.success || body.result?.permanent_bounces?.length || body.result?.suppressed_recipients?.length) {
      throw new Error(`Cloudflare Email Service did not accept the recipient: ${body.errors?.[0]?.message ?? 'delivery rejected'}`)
    }
    return { provider, messageId: body.result?.message_id ?? null }
  }

  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) throw new Error('Resend requires RESEND_API_KEY.')

  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || 'MotionSlides <auth@motionslides.app>',
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
    }),
  })

  if (!response.ok) {
    throw new Error(`Resend rejected the message: ${await responseError(response)}`)
  }
  const body = await response.json() as { id?: string }
  return { provider, messageId: body.id ?? null }
}
