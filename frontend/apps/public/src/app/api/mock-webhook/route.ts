import { createHmac, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') || 'http://localhost:3000';

// Matches backend/src/config/env.ts default for local mock provider
const MOCK_WEBHOOK_SECRET =
  process.env.MOCK_WEBHOOK_SECRET || 'mock_webhook_secret_dev_only';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      orderId?: string;
      amountMinor?: number;
      currency?: string;
    };

    if (!body.orderId) {
      return NextResponse.json(
        { success: false, error: { code: 'VALIDATION_ERROR', message: 'orderId is required' } },
        { status: 400 },
      );
    }

    const payload = JSON.stringify({
      eventId: `evt_mock_${randomUUID()}`,
      event: 'payment.captured',
      payload: {
        orderId: body.orderId,
        paymentId: `pay_mock_${randomUUID().replace(/-/g, '').slice(0, 14)}`,
        amountMinor: body.amountMinor ?? 0,
        currency: body.currency ?? 'INR',
      },
    });

    const signature = createHmac('sha256', MOCK_WEBHOOK_SECRET)
      .update(payload)
      .digest('hex');

    const backendRes = await fetch(`${API_BASE_URL}/api/v1/webhooks/payments/mock`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Mock-Signature': signature,
      },
      body: payload,
    });

    const text = await backendRes.text();
    if (!backendRes.ok) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'WEBHOOK_FAILED',
            message: text || `Backend webhook returned ${backendRes.status}`,
          },
        },
        { status: backendRes.status },
      );
    }

    return NextResponse.json(text ? JSON.parse(text) : { success: true, data: { outcome: 'duplicate' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to dispatch mock webhook';
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_ERROR', message } },
      { status: 500 },
    );
  }
}
