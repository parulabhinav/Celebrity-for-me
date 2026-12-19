'use client';

import React from 'react';
import { ForgotPasswordOtpFlow } from '@cfm/ui/OtpAuthFlows';
import { MinimalPortalHeader } from '@cfm/ui/ShellPrimitives';

export default function CelebrityForgotPasswordPage() {
  return (
    <>
      <MinimalPortalHeader title="CelebrityForMe Portal" subtitle="Talent Studio" href="/login" />
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <ForgotPasswordOtpFlow portalLabel="Celebrity Account Recovery" loginHref="/login" />
      </div>
    </>
  );
}
