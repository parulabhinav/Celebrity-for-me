'use client';

import React from 'react';
import { ForgotPasswordOtpFlow } from '@cfm/ui/OtpAuthFlows';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

export default function AdminForgotPasswordPage() {
  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Admin" subtitle="Sovereign Governance" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <ForgotPasswordOtpFlow portalLabel="Admin Console Recovery" loginHref="/login" />
      </div>
    </>
  );
}
